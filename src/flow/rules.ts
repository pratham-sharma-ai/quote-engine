// Server only. Every rule becomes one SQL check. Three AIs from three companies write it on their own.
// Code runs all three on the same made-up answers. At least two must behave the same in every case.
import { z } from "zod";
import { askModel, type Model } from "@/checks/llm";
import { inventedNumbers } from "@/checks/database";
import { numbers } from "@/pipeline/words";
import { ANSWER_TABLES, q, readAll, tryCheck, write } from "./db";
import { change, load, step } from "./store";
import type { Check, Row } from "./types";

const Schema = z.object({ checks: z.array(z.object({
  rule_no: z.number(), sql: z.string().describe("One SQLite SELECT"),
  unclear: z.string().describe("Only if the rule cannot be applied without asking the buyer what they mean: that question in max 15 plain words. Else empty"),
  meanings: z.array(z.string()).describe("If unclear: 2 or 3 exact meanings the buyer could choose, each with its limit. Else empty"),
  kind: z.enum(["number", "yes_no"]),
})) });
const PROMPT = (rules: Row[], said: Record<string, string>, items: Row[]) => `A buyer has rules for vendors. Write one SQLite SELECT for each rule.

THE TABLE. It already has one row for each vendor (or for each vendor and item) and rule. number and yes are NULL if the vendor did not say.
${ANSWER_TABLES}

Each SELECT returns the columns vendor, item_code, result for its own rule_no only. result is 'pass', 'fail' or 'not_stated'.
- A rule of kind number is judged on number, against the limit in the rule. A rule of kind yes_no is judged on yes, which is 'yes', 'no' or NULL.
- NULL is 'not_stated'. Use no number that is not in the rule.
- If a rule has different limits for different items, use item_code in the CASE so that every item gets its own limit. That is not unclear.
- Meanings must keep every limit the rule already has.
- unclear is for a rule that two careful buyers would apply differently because a word like "reasonable", "adequate" or "soon" has no limit. A rule with a clear limit or a clear yes or no is not unclear.
${rules.some((r) => r.about === "item") ? `\nTHE ITEMS (item_code | name)\n${items.map((i) => `${i.item_code} | ${i.name}`).join("\n")}\n` : ""}
THE RULES
${rules.map((r) => `${r.rule_no}. (kind ${r.kind}) "${r.rule}"${said[`rule:${r.rule_no}`] ? ` The buyer explained: ${said[`rule:${r.rule_no}`]}` : ""}\n   Question put to each quote: ${r.ask}`).join("\n")}`;

/** Every answer worth testing: nothing, yes, no, and numbers on, just under and just over each limit. */
function cases(rule: Row, words: string, items: Row[]): Row[] {
  const n = rule.kind === "number" ? [null, ...new Set([0, 1, ...numbers(words).flatMap((x) => [x - 1, x - 0.01, x, x + 0.01, x + 1, x * 2])])].filter((x) => x == null || x >= 0) : [null];
  const y = rule.kind === "number" ? [null] : [null, "yes", "no"];
  const codes = rule.about === "item" ? items.map((i) => i.item_code) : [null];
  return codes.flatMap((c) => n.flatMap((a) => y.map((b) => [a, b, c] as const))).map(([number, yes, item_code], i) => ({ vendor: `V${i + 1}`, rule_no: rule.rule_no, item_code, number, yes, said: null, source: null }));
}
const answers = async (sql: string, rows: Row[]) => { try { const got = await tryCheck(sql, rows); return rows.map((r) => { const g = got.filter((x) => x.vendor === r.vendor); return g.length === 1 && ["pass", "fail", "not_stated"].includes(String(g[0].result)) ? String(g[0].result) : "error"; }); } catch { return null; } };

export async function makeChecks(only?: number) {
  const db = await readAll(), rules = db.rfx_rules.filter((r) => r.about !== "none" && (only == null || r.rule_no === only)), rfx = load().rfx; if (!rfx || !rules.length) return;
  change((s) => { s.checking = Date.now(); if (only == null) s.checks = []; else for (const c of s.checks) if (c.rule_no === only) c.busy = true; });
  try {
    const said = load().answers, prompt = PROMPT(rules, said, db.rfx_items), who: Model[] = ["Claude", "Gemini", "ChatGPT"];
    const got = await Promise.all(who.map(async (m) => {
      const done = step(rfx.id, { who: m === "Claude" ? "Claude Opus" : m, say: `Writes the SQL check for ${rules.length} rule${rules.length > 1 ? "s" : ""}, on its own`, state: "run" });
      try { const { data } = await askModel(m, prompt, Schema); done({ state: "done", sql: data.checks.map((c) => `-- rule ${c.rule_no}\n${c.sql.trim().replace(/;?$/, ";")}`).join("\n") }); return data.checks; }
      catch (e) { done({ state: "failed", detail: [e instanceof Error ? e.message : String(e)] }); return []; }
    }));
    const ref = step(rfx.id, { who: "Code", say: "Runs all three on the same test answers", state: "run" }), log: string[] = [], out: Check[] = [], fixes: string[] = [];
    for (const r of rules) {
      const no = Number(r.rule_no), told = said[`rule:${no}`], text = `${r.rule} ${told ?? ""}`, theirs = got.map((g) => g.find((c) => c.rule_no === no));
      const unclear = told ? [] : theirs.filter((c) => c?.unclear), kind = told ? (theirs[0]?.kind ?? String(r.kind)) : String(r.kind);
      if (kind !== r.kind) fixes.push(`UPDATE rfx_rules SET kind = ${q(kind)} WHERE rule_no = ${no};`);
      const rows = cases({ ...r, kind }, text, db.rfx_items), res = await Promise.all(theirs.map((c) => (c && !inventedNumbers(c.sql, `${text} ${no}`).length ? answers(c.sql, rows) : null)));
      let best = -1, votes: number[] = [];
      res.forEach((x, i) => { if (!x || x.includes("error")) return; const v = res.flatMap((y, k) => (y && y.join() === x.join() ? [k] : [])); if (v.length > votes.length) { best = i; votes = v; } });
      const c: Check = { rule_no: no, sql: best >= 0 ? theirs[best]!.sql.trim() : "", agreed: votes.map((k) => who[k]), cases: rows.length };
      if (unclear.length >= 2) { c.unclear = unclear[0]!.unclear; c.meanings = [...new Set(unclear[0]!.meanings)].slice(0, 3); }
      else if (votes.length < 2) c.failed = "The AIs wrote checks that do not agree.";
      log.push(`Rule ${no}: ${c.unclear ? `unclear, ${unclear.length} of 3 would ask you` : c.failed ? c.failed : `${votes.length} of 3 agree in all ${rows.length} cases`}`); out.push(c);
    }
    ref({ state: "done", detail: log });
    if (fixes.length) await write(fixes);
    change((s) => { s.checks = [...s.checks.filter((c) => !out.some((o) => o.rule_no === c.rule_no)), ...out].sort((a, b) => a.rule_no - b.rule_no); });
  } finally { change((s) => { s.checking = null; for (const c of s.checks) c.busy = false; }); }
}

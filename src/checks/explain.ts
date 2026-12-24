// Server only. AI puts the result in words. Code makes sure it used no number that is not in the result.
import { createHash } from "node:crypto";
import { z } from "zod";
import { numbers } from "@/pipeline/words";
import { askModel } from "./llm";
import { changeChecks, loadChecks } from "./store";
import type { Row, Rule } from "./types";
const Schema = z.object({ text: z.string().describe("Max 45 plain words") });
export const toldKey = (rule: Rule, run: string, rows: Row[]) => createHash("sha1").update(JSON.stringify([rule.id, rule.sql, run, rows])).digest("hex").slice(0, 16);
const live = new Set<string>();
export async function explain(rule: Rule, run: string, rows: (Row & { name: string })[], plainRows: Row[]) {
  const key = toldKey(rule, run, plainRows); if (live.has(key) || loadChecks().told[key]) return; live.add(key);
  try {
    const n = (r: string) => rows.filter((x) => x.result === r).length, open = rows.filter((x) => x.result !== "pass");
    const facts = `THE BUYER'S RULE\n"${rule.quote}"\n\nHOW IT WAS CHECKED\n${rule.reason}\n\nTHE RESULT\n${rows.length} checked: ${n("pass")} pass, ${n("fail")} fail, ${n("not_stated")} not stated.\n${open.slice(0, 40).map((r) => `${r.name}: ${r.result.replace("_", " ")}, asked ${r.asked ?? "nothing"}, offered ${r.offered ?? "not written"}`).join("\n") || rows.slice(0, 5).map((r) => `${r.name}: pass, asked ${r.asked}, offered ${r.offered}`).join("\n")}`;
    const ask = `Explain this result to a buyer in very plain words: what was found, on which items, and what to do next. Use only the facts and numbers below. Do not calculate. If everything passes, one short sentence.\n\n${facts}`;
    const ours = new Set(numbers(facts)); let text = "", wrong: number[] = [];
    for (let i = 0; i < 2; i++) { text = (await askModel("Claude", wrong.length ? `${ask}\n\nYour last answer used ${wrong.join(", ")}, which is not in the facts. Do not use it.` : ask, Schema, "sonnet")).data.text; wrong = numbers(text).filter((x) => !ours.has(x)); if (!wrong.length) break; }
    changeChecks((c) => { c.told[key] = { key, text: wrong.length ? "" : text, ok: !wrong.length, sent: ask, note: wrong.length ? `The explanation used ${wrong.join(", ")}, which is not in the result, so code removed it.` : "Code checked that every number here is in the result." }; });
  } catch { /* the rows still stand without words */ } finally { live.delete(key); }
}

import { NextResponse } from "next/server";
import { bad, snapshotGuard } from "@/lib/api-utils";
import { argue, isArguing, readRfx } from "@/checks/argue";
import { ddl, runCheck, vendorData } from "@/checks/database";
import { explain, toldKey } from "@/checks/explain";
import { changeChecks, changeRule, loadChecks, rfxText } from "@/checks/store";
import type { Row } from "@/checks/types";
import { load } from "@/pipeline/state";
export const dynamic = "force-dynamic";
const start = (p: Promise<unknown>) => { void p.catch(console.error); };

/** Everything the screen shows. Results are worked out again on every call, by running the approved SQL. */
export async function GET(req: Request) {
  const c = loadChecks(), st = load(), done = st.runs.filter((r) => r.steps.match.state === "done"), want = new URL(req.url).searchParams.get("vendor");
  for (const r of c.rules) if (r.status === "working" && !isArguing(r.id) && !c.reading) r.status = "failed";
  const run = done.find((r) => r.id === want) ?? done.find((r) => r.label.startsWith("Eastern")) ?? done[0];
  const data = run ? vendorData(st, run) : null, name = (s: string) => st.items.find((i) => i.code === s)?.name ?? (s === "vendor" ? "Whole quote" : s);
  const results = data ? await Promise.all(c.rules.filter((r) => r.status === "locked").map(async (r) => {
    let rows: Row[] = [], error: string | null = null; const t = performance.now();
    try { rows = await runCheck(r.sql, data, st.items); } catch (e) { error = e instanceof Error ? e.message : String(e); }
    const told = c.told[toldKey(r, run!.id, rows)];
    if (!error && !told && !snapshotGuard()) start(explain(r, run!.id, rows.map((x) => ({ ...x, name: name(x.subject) })), rows));
    return { rule: r.id, ms: Math.round((performance.now() - t) * 10) / 10, error, told: told ?? null, rows: rows.map((x) => {
      const line = run!.lines.find((l) => l.match?.codes.includes(x.subject)), ch = run!.charges.find((k) => k.label === x.subject);
      return { ...x, name: name(x.subject), quote: line?.quote ?? ch?.quote ?? (x.subject === "vendor" ? run!.payment?.quote : "") ?? "" };
    }) };
  })) : [];
  return NextResponse.json({ ...c, told: undefined, ddl: st.items.length ? ddl(st.items) : "", item_count: st.items.length, vendors: done.map((r) => ({ id: r.id, label: r.label })), vendor: run?.id ?? null, run: run ?? null, data, results });
}
export async function POST(req: Request) {
  const blocked = snapshotGuard(); if (blocked) return blocked;
  try {
    const b = await req.json(), rule = loadChecks().rules.find((r) => r.id === b.rule);
    switch (b.do) {
      case "start": changeChecks((c) => { c.rfx = rfxText(); }); start(readRfx()); break;
      case "add": { const t = String(b.text ?? "").trim(); if (t.length < 8) return bad("Write the rule as a sentence"); start(readRfx(t)); break; }
      case "again": if (rule) start(argue(rule.id)); break;
      case "approve": if (rule?.status !== "ready") return bad("This check is not ready"); changeRule(rule.id, (r) => { r.status = "locked"; }); break;
      case "remove": changeChecks((c) => { c.rules = c.rules.filter((r) => r.id !== b.rule); if (rule) c.rfx = c.rfx.split("\n").filter((l) => l.replace(/^\d+\.\s*/, "").trim() !== rule.quote.trim()).join("\n"); }); break;
      case "meaning": { // the buyer says what an open rule means, or accepts what the AI chose
        if (!rule?.invented) return bad("That question is already settled"); const own = String(b.text ?? "").trim();
        changeRule(rule.id, (r) => { r.decided.push(own ? `The buyer means: ${own}` : `The buyer agrees with this: ${r.assumed || r.reason} (${r.invented!.join(", ")})`); r.invented = undefined; if (!own) { r.status = r.tests.some((t) => t.options) ? "ask" : "ready"; r.events.push({ id: crypto.randomUUID(), who: "You", role: "buyer", at: Date.now(), state: "done", say: "Yes, that is what I mean." }); } });
        if (own) start(argue(rule.id, "meaning")); break; }
      case "answer": { // the buyer settles what the AIs could not
        const t = rule?.tests.find((x) => x.id === b.test), o = t?.options?.[b.option]; if (!rule || !t || !o) return bad("That question is already settled");
        changeRule(rule.id, (r) => { const x = r.tests.find((q) => q.id === t.id)!; x.expect = o.expect; x.options = undefined; x.settled = "You decided"; x.by = "You"; if (x.against) r.tests = r.tests.filter((q) => q.id !== x.against); x.against = undefined; r.decided.push(`For the case "${x.name}", with ${x.rows.map((q) => `${q.table}: ${q.cells.map((k) => `${k.column} = ${k.value ?? "NULL"}`).join(", ")}`).join("; ")}, the right answer is ${o.expect.map((e) => `${e.subject} = ${e.result}`).join(", ") || "no rows"}. Judge every similar case the same way.`); r.events.push({ id: crypto.randomUUID(), who: "You", role: "buyer", at: Date.now(), state: "done", say: `For “${x.name}” the right answer is: ${o.expect.map((e) => `${e.subject} = ${e.result.replace("_", " ")}`).join(", ") || "no result"}.` }); });
        if (!loadChecks().rules.find((r) => r.id === rule.id)!.tests.some((x) => x.options)) start(argue(rule.id, "answer")); break; }
      default: return bad("Unknown action");
    }
    return NextResponse.json({ ok: true });
  } catch (e) { return bad(e instanceof Error ? e.message : String(e)); }
}

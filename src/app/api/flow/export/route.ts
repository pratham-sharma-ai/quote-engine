// Everything the system decided, in one Excel file, stamped with the time.
import * as XLSX from "xlsx";
import { evaluate } from "@/flow/award";
import { actOnline } from "@/flow/act";
import { ONLINE, type Act } from "@/flow/online";
import { load } from "@/flow/store";
import { visit } from "@/flow/visit";
export const runtime = "nodejs"; export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  if (!ONLINE) return save();
  try { return await visit(JSON.parse(new URL(req.url).searchParams.get("did") ?? "[]") as Act[], actOnline, save); } catch (e) { return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 400 }); }
}
async function save() {
  const st = load(), ev = await evaluate(st), wb = XLSX.utils.book_new(), name = (v: unknown) => st.quotes.find((d) => d.id === v)?.label ?? String(v ?? ""), item = (c: unknown) => String(ev.db.rfx_items.find((i) => i.item_code === c)?.name ?? c ?? "");
  const add = (t: string, rows: object[]) => XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows.length ? rows : [{ empty: "" }]), t);
  add("award", (st.result?.plan.picks ?? []).map((p) => ({ item_code: p.item_code, item: item(p.item_code), vendor: name(p.vendor), quantity: p.qty, lot: p.lot, price_inr: p.price, value: p.value })));
  add("award_vendors", (st.result?.plan.vendors ?? []).map((v) => ({ ...v, vendor: name(v.vendor), items: v.items.join(", ") })));
  add("no_award", st.result?.plan.none ?? []);
  add("questions", ev.questions.map((q) => ({ about: q.about, question: q.title, why: q.why, options: q.options.map((o) => o.label).join(" / "), your_answer: q.options.find((o) => o.value === q.answer)?.label ?? q.answer ?? "not answered" })));
  add("offers", ev.offers.map((o) => ({ vendor: name(o.vendor), item_code: o.item_code, item: item(o.item_code), state: o.state, price_inr: o.price, why: o.why.join(" ") })));
  add("rule_results", ev.checks.map((c) => ({ ...c, vendor: name(c.vendor) })));
  for (const t of Object.keys(ev.db)) add(t, ev.db[t].map((r) => ("vendor" in r && t !== "vendors" ? { ...r, vendor: name(r.vendor) } : r)));
  add("rule_sql", st.checks.map((c) => ({ rule_no: c.rule_no, sql: c.sql, agreed: c.agreed.join(", "), cases: c.cases, unclear: c.unclear })));
  add("about", [{ saved_at: new Date().toISOString(), award_run_at: st.result ? new Date(st.result.at).toISOString() : "not run", up_to_date: st.result?.hash === ev.hash, data_id: ev.hash, ...st.settings }]);
  return new Response(new Uint8Array(XLSX.write(wb, { type: "buffer", bookType: "xlsx" })), { headers: { "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "content-disposition": `attachment; filename="rfx-results-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}.xlsx"` } });
}

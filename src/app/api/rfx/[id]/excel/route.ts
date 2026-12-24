import * as XLSX from "xlsx";
import { compare } from "@/engine/compute";
import { byToken, load } from "@/engine/store";
import type { RfxEvent } from "@/engine/types";
import { bad } from "@/lib/api-utils";
export const dynamic = "force-dynamic";
type Row = (string | number | null)[];

/** What vendors get: no past prices, no rules, no other vendors. */
function rfxSheets(ev: RfxEvent): [string, Row[]][] {
  const { rfx } = ev, sites = rfx.items.some((i) => i.group);
  return [
    ["Items", [[rfx.title], [rfx.scope], [], ["No.", "Item", "Specification", ...(sites ? ["Site"] : []), "Quantity", "Unit", "Your price", "Price is per", "Currency", "Notes"], ...rfx.items.map((i, k): Row => [k + 1, i.name, i.spec, ...(sites ? [i.group] : []), i.qty, i.unit])]],
    ["Questions", [["No.", "Question", "Must pass", "Your answer"], ...rfx.questions.map((q, k): Row => [k + 1, q.text, q.must_pass ? "Yes" : ""])]],
    ["Terms", rfx.terms.map((t) => [t.text])],
  ];
}
function comparisonSheets(ev: RfxEvent): [string, Row[]][] {
  const c = compare(ev), vs = ev.vendors.filter((v) => c.vendors.some((s) => s.vendor_id === v.id)), nm = new Map(ev.vendors.map((v) => [v.id, v.name]));
  const cell = (i: string, v: string) => c.cells.find((x) => x.item_id === i && x.vendor_id === v);
  const grid = (get: (i: string, v: string) => string | number | null): Row[] => [["Item", "Quantity", "Unit", "Last price", ...vs.map((v) => v.name)], ...ev.rfx.items.map((i): Row => [i.name, i.qty, i.unit, i.last_price, ...vs.map((v) => get(i.id, v.id))])];
  return [
    ["Comparison", grid((i, v) => cell(i, v)?.price ?? null)],
    ["As quoted", grid((i, v) => cell(i, v)?.as_quoted ?? "")],
    ["How we got there", [["Item", "Vendor", "Working", "Open points"], ...c.cells.filter((x) => x.quoted).map((x): Row => [ev.rfx.items.find((i) => i.id === x.item_id)!.name, nm.get(x.vendor_id)!, x.steps.join("  "), x.flags.map((f) => f.text + (f.settled ? " (settled)" : "")).join(" ")])]],
    ["Questionnaire", [["Question", ...vs.map((v) => v.name)], ...ev.rfx.questions.map((q): Row => [q.text, ...vs.map((v) => { const a = c.quality.find((x) => x.vendor_id === v.id && x.question_id === q.id); return a ? `${a.answer} (${a.status.replace("_", " ")})` : ""; })]), ["Score", ...vs.map((v) => c.vendors.find((s) => s.vendor_id === v.id)?.score ?? null)]]],
    ["Award", c.recommended ? [["Item", "Vendor", `Price (${ev.rules.currency})`, "Spend"], ...c.recommended.picks.map((p): Row => [ev.rfx.items.find((i) => i.id === p.item_id)!.name, nm.get(p.vendor_id)!, p.price, p.spend]), [], ["Volume rebate", "", "", -c.recommended.rebate], ["Total", "", "", c.recommended.net], ["Saving vs last time", "", "", c.recommended.saving]] : [["Nothing to award yet"]]],
  ];
}
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, forVendor = new URL(req.url).searchParams.get("token");
  const ev = forVendor ? byToken(forVendor)?.ev : load(id);
  if (!ev || ev.id !== id) return bad("Not found", 404);
  const kind = forVendor ? "rfx" : new URL(req.url).searchParams.get("kind");
  const wb = XLSX.utils.book_new();
  for (const [name, rows] of kind === "rfx" ? rfxSheets(ev) : comparisonSheets(ev)) { const ws = XLSX.utils.aoa_to_sheet(rows); ws["!cols"] = (rows.find((r) => r.length > 1) ?? []).map((_, i) => ({ wch: i < 2 ? 34 : 18 })); XLSX.utils.book_append_sheet(wb, ws, name); }
  return new Response(new Uint8Array(XLSX.write(wb, { type: "buffer", bookType: "xlsx" })), { headers: { "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "content-disposition": `attachment; filename="${kind === "rfx" ? "request-for-quote" : "comparison"}.xlsx"` } });
}

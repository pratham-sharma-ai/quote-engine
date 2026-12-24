// Excel export of exactly what the buyer sees: prices, as-quoted values, questionnaire, documents and the split.
import { QUESTIONNAIRE, SKUS, VENDOR_BY_ID } from "@/data/company-seed";
import { asQuoted } from "./format";
import { FLAG_LABEL } from "./kg";
import type { Derived } from "./workspace";

export async function exportComparison(d: Derived) {
  const X = await import("xlsx");
  const ids = d.summaries.map((s) => s.vendor_id);
  const names = ids.map((id) => VENDOR_BY_ID.get(id)!.vendor_name);
  const line = (sku: string, v: string) => d.lines.find((l) => l.sku_id === sku && l.vendor_id === v);
  const rec = d.scenarios.find((s) => s.key === "capped_55_l1_qualified");
  const pick = new Map(rec?.allocations.map((a) => [a.sku_id, a]));
  const wb = X.utils.book_new();
  const add = (name: string, rows: (string | number | null)[][], widths: number[]) => {
    const ws = X.utils.aoa_to_sheet(rows);
    ws["!cols"] = widths.map((wch) => ({ wch }));
    X.utils.book_append_sheet(wb, ws, name);
  };
  add("Comparison", [["Item", "Boxes", "Last quarter ₹/box", ...names.map((n) => `${n} ₹/box delivered`), "Our pick", "To check"],
    ...SKUS.map((s) => [s.product_name, s.quarterly_qty, s.q4_baseline_inr, ...ids.map((v) => line(s.sku_id, v)?.effective_landed_inr ?? null), VENDOR_BY_ID.get(pick.get(s.sku_id)?.vendor_id ?? "")?.vendor_name ?? "",
      ids.flatMap((v) => (line(s.sku_id, v)?.flags ?? []).map((f) => `${VENDOR_BY_ID.get(v)!.short_name}: ${FLAG_LABEL[f]}`)).join("; ")])], [40, 10, 14, ...ids.map(() => 18), 28, 70]);
  add("As quoted", [["Item", ...names], ...SKUS.map((s) => [s.product_name, ...ids.map((v) => { const l = line(s.sku_id, v); return l ? asQuoted(l) : ""; })])], [40, ...ids.map(() => 22)]);
  add("Questionnaire", [["Question", ...names], ...QUESTIONNAIRE.map((q) => [q.question, ...ids.map((v) => { const a = d.quality[v]?.answers.find((x) => x.q_id === q.q_id); return a ? `${a.answer} (${a.status.replace("_", " ")})` : ""; })]), ["Score out of 100", ...ids.map((v) => d.ctx.vendors.get(v)!.quality_score)]], [60, ...ids.map(() => 34)]);
  add("Documents", [["Vendor", "File", "What it is", "Valid until", "Concern"], ...ids.flatMap((v) => (d.quality[v]?.documents ?? []).map((x) => [VENDOR_BY_ID.get(v)!.vendor_name, x.file, x.what_it_is, x.valid_until, x.concern]))], [28, 34, 30, 14, 70]);
  if (rec) add("Recommended split", [["Item", "Vendor", "₹/box", "Spend ₹"], ...rec.allocations.map((a) => [SKUS.find((s) => s.sku_id === a.sku_id)!.product_name, VENDOR_BY_ID.get(a.vendor_id)!.vendor_name, a.landed_inr, a.spend_inr]), [], ["Volume discount", "", "", -rec.rebate_inr], ["Total", "", "", rec.net_total_inr]], [40, 28, 10, 16]);
  X.writeFile(wb, "carton-quote-comparison.xlsx");
}

// How well did the live reads do? Compares one RFx's reads with what the sample files really say.
// The answer key is used only here. Usage: npx tsx --tsconfig tsconfig.json scripts/score-live.ts <rfx id>
import { VENDOR_BY_ID, SKUS } from "../src/data/company-seed";
import { allTruth } from "../src/data/vendor-quotes-truth";
import { load } from "../src/engine/store";
const ev = load(process.argv[2])!, per: Record<string, [number, string]> = { per_box: [1, "item_unit"], per_100_pcs: [100, "item_unit"], per_bundle_25: [25, "item_unit"], per_kg: [1, "kg"], usd_per_1000: [1000, "item_unit"] };
let ok = 0, all = 0, silent = 0;
for (const t of allTruth()) {
  const v = ev.vendors.find((x) => x.name === VENDOR_BY_ID.get(t.vendor_id)!.vendor_name), item = ev.rfx.items.find((i) => i.name === SKUS.find((s) => s.sku_id === t.sku_id)!.product_name);
  const l = item && v && ev.replies[v.id].read?.prices.lines.find((x) => x.item_id === item.id);
  if (!l) continue;
  all++;
  const right = t.raw_uom === "missing" ? l.state === "not_quoted" : t.raw_uom === "same_as_q4" ? l.state === "same_as_before" : l.price != null && Math.abs(l.price / l.per_qty - t.raw_quoted_value! / per[t.raw_uom][0]) < 0.006 && l.per_unit === per[t.raw_uom][1] && l.currency === t.raw_currency;
  if (right) ok++; else { const said = l.confidence < 0.85; if (!said) silent++; console.log(`${v!.name} / ${item!.name}: file says ${t.raw_quoted_value} ${t.raw_uom}; we read ${l.price} per ${l.per_qty} ${l.per_unit} ${l.state}. ${said ? "Marked not sure." : "NOT FLAGGED"}`); }
}
console.log(`${ok} of ${all} read correctly. Wrong and not flagged: ${silent}`);

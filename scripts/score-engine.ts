// How well did the engine do on the five sample files? The answer key is used only here.
// Usage: npx tsx --tsconfig tsconfig.json scripts/score-engine.ts
import { VENDOR_BY_ID } from "../src/data/company-seed";
import { allTruth } from "../src/data/vendor-quotes-truth";
import { calculate } from "../src/pipeline/calculate";
import { load } from "../src/pipeline/state";
const per: Record<string, [number, string]> = { per_box: [1, "piece"], per_100_pcs: [100, "piece"], per_bundle_25: [25, "piece"], per_kg: [1, "kg"], usd_per_1000: [1000, "piece"] };
const st = load(), calc = calculate(st); let ok = 0, all = 0, silent = 0; const by: Record<string, number> = {};
for (const t of allTruth()) {
  const run = st.runs.find((r) => r.label === VENDOR_BY_ID.get(t.vendor_id)!.vendor_name); if (!run || run.steps.match.state !== "done") continue;
  const item = st.items.find((i) => i.code.endsWith(t.sku_id.slice(-3)))!, row = calc[run.id].rows.find((r) => r.code === item.code), l = run.lines.find((x) => x.id === row?.line_id);
  all++; const m = l?.match?.by ?? "none"; by[m] = (by[m] ?? 0) + 1;
  const right = t.raw_uom === "missing" ? !row : t.raw_uom === "same_as_q4" ? l?.says === "same_as_before" : l?.price != null && Math.abs(l.price / l.per_qty - t.raw_quoted_value! / per[t.raw_uom][0]) < 0.006 && l.per_unit === per[t.raw_uom][1] && l.currency === t.raw_currency;
  if (right) ok++; else { const said = !!row?.flags.length; if (!said) silent++; console.log(`${run.label} / ${item.name}: file says ${t.raw_quoted_value} ${t.raw_uom}; we have ${l?.price ?? "nothing"} per ${l?.per_qty} ${l?.per_unit}. ${said ? `Flagged: ${row!.flags.map((f) => f.text).join(" ")}` : "NOT FLAGGED"}`); }
}
console.log(`${ok} of ${all} right. Wrong and not flagged: ${silent}. Matched by`, by);
for (const r of st.runs) console.log(r.label, r.error ?? "", Object.entries(r.steps).map(([k, s]) => `${k} ${s.state} ${((s.ms ?? 0) / 1000).toFixed(1)}s`).join(", "), "| lines", r.lines.length, "| not proven", r.lines.filter((l) => !l.proof?.ok).map((l) => `${l.label}: ${l.proof?.text}`), "| asks", calc[r.id].asks.map((a) => a.text), "| unplaced", calc[r.id].unplaced.length, "| missing", calc[r.id].missing.length, "| said no", calc[r.id].declined.length, "| flagged", calc[r.id].rows.filter((x) => x.flags.length).length);

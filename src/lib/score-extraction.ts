// Scores raw AI extraction against what each vendor file actually says (vendor-quotes-truth).
// Used by the snapshot capture and by `npm run verify` to report extraction accuracy honestly.
import { SKUS, VENDORS } from "@/data/company-seed";
import { allTruth, GANESH_SMUDGES } from "@/data/vendor-quotes-truth";
import { MIN_CONFIDENCE } from "./normalize";
import type { RawQuoteLine } from "./types";

export interface VendorAccuracy {
  vendor_id: string;
  short_name: string;
  exact: number; // lines where value, unit and any stated BF grade match the file
  total: number;
  /** Misreads that the trust gate still catches (low confidence) — e.g. the designed smudge. */
  caught_misreads: string[];
  /** Misreads that would slip past the confidence gate — these are real accuracy failures. */
  uncaught_misreads: string[];
}

const sameNum = (a: number | null, b: number | null) =>
  a === b || (a != null && b != null && Math.abs(a - b) < 0.005);

export function scoreExtraction(raw: RawQuoteLine[]): VendorAccuracy[] {
  const truth = allTruth();
  return VENDORS.map((v) => {
    const caught: string[] = [];
    const uncaught: string[] = [];
    for (const s of SKUS) {
      const a = raw.find((l) => l.vendor_id === v.vendor_id && l.sku_id === s.sku_id);
      const t = truth.find((l) => l.vendor_id === v.vendor_id && l.sku_id === s.sku_id)!;
      if (!a) { uncaught.push(`${s.sku_id}: not returned`); continue; }
      // BF is only scored where the file states a grade that differs from the RFx spec.
      const bfStated = t.extracted_bf != null && t.extracted_bf !== s.required_bf;
      const ok = a.raw_uom === t.raw_uom && sameNum(a.raw_quoted_value, t.raw_quoted_value) && (!bfStated || a.extracted_bf === t.extracted_bf);
      if (ok) continue;
      const msg = `${s.sku_id}: read ${a.raw_quoted_value ?? "—"} ${a.raw_uom}${bfStated ? ` BF${a.extracted_bf}` : ""} (conf ${a.confidence}) · file says ${t.raw_quoted_value ?? "—"} ${t.raw_uom}${bfStated ? ` BF${t.extracted_bf}` : ""}`;
      const gated = a.confidence < MIN_CONFIDENCE || (v.vendor_id === "VND-GANESH" && s.sku_id in GANESH_SMUDGES && a.confidence < MIN_CONFIDENCE);
      (gated ? caught : uncaught).push(msg);
    }
    return { vendor_id: v.vendor_id, short_name: v.short_name, exact: SKUS.length - caught.length - uncaught.length, total: SKUS.length, caught_misreads: caught, uncaught_misreads: uncaught };
  });
}

export function printAccuracy(acc: VendorAccuracy[]) {
  for (const a of acc) {
    console.log(`  ${a.short_name.padEnd(8)} ${a.exact}/${a.total} exact${a.caught_misreads.length ? ` · ${a.caught_misreads.length} misread caught by trust gate` : ""}${a.uncaught_misreads.length ? ` · ${a.uncaught_misreads.length} UNCAUGHT` : ""}`);
    for (const m of a.caught_misreads) console.log(`      caught:   ${m}`);
    for (const m of a.uncaught_misreads) console.log(`      UNCAUGHT: ${m}`);
  }
}

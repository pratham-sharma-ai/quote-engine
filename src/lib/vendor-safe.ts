// The RFx goes to vendors, so nothing that weakens our negotiating position may be in it.
import { VENDORS } from "@/data/company-seed";
import type { CopilotGenerate } from "./ai/schemas";

const INTERNAL = /₹\s?[\d.,]+\s*(crore|lakh|cr\b|l\b)|₹\s?\d{1,2}(,\d{2})+,\d{3}|last (quarter|year)[’']?s? (price|spend|rate|total)|\b(we|was) paid\b|55\s?%|\bmemo\b|sign-?off|\bCFO\b|VP Procurement|VP waiver|crush damage/i;
const FEES = VENDORS.flatMap((v) => [v.plant2_surcharge_inr, v.stereo_fee_per_sku_inr]).filter((n): n is number => !!n);

/** True when a sentence would show vendors our last price, limits, approval rules or another vendor's fee. */
export const revealsInternal = (text: string) => INTERNAL.test(text) || VENDORS.some((v) => text.includes(v.short_name)) || FEES.some((n) => text.includes(`₹${n.toFixed(2)}`) || text.includes(`₹${n.toLocaleString("en-IN")}`));

const safeText = (text: string) => text.split(/(?<=[.!?])\s+(?=[A-Z])/).filter((s) => !revealsInternal(s)).join(" ");

export function vendorSafe(g: CopilotGenerate): CopilotGenerate {
  return {
    ...g,
    scope_summary: safeText(g.scope_summary),
    sections: g.sections.map((s) => ({ ...s, body: safeText(s.body) })).filter((s) => s.body),
    commercial_clauses: g.commercial_clauses.filter((c) => !revealsInternal(c.clause)),
  };
}

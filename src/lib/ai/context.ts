// Grounding text sent to Claude: SKU master, company rules, vendor directory.
import {
  COMPANY_DESC,
  COMPANY_NAME,
  EVENT_ID,
  KG_DEFINITIONS,
  KG_DOCUMENTS,
  KG_RULES,
  QUESTIONNAIRE,
  SKUS,
  VENDORS,
} from "@/data/company-seed";

export function skuTable(): string {
  const head = "sku_id | product | ply | required_bf | weight_kg | qtr_qty | plant | q4_rate_inr";
  return [head, ...SKUS.map((s) => `${s.sku_id} | ${s.product_name} | ${s.ply} | BF-${s.required_bf} | ${s.weight_kg} | ${s.quarterly_qty} | ${s.plant} | ${s.q4_baseline_inr}`)].join("\n");
}

export function kgContext(): string {
  return [
    `Company: ${COMPANY_NAME}, ${COMPANY_DESC}. Event ${EVENT_ID}: Q1 FY27 corrugated cartons for the East Hub (Plant 1 and Plant 2, Howrah). Q4 FY26 baseline ₹4,23,80,000 for 30 SKUs.`,
    "DOCUMENTS:",
    ...KG_DOCUMENTS.map((d) => `[${d.doc_id}] ${d.title} — ${d.excerpt}`),
    "DEFINITIONS:",
    ...KG_DEFINITIONS.map((d) => `[${d.def_id}] ${d.name}: ${d.formula}. ${d.description}`),
    "RULES:",
    ...KG_RULES.map((r) => `[${r.rule_id}] (${r.category}) ${r.summary}`),
    "QUESTIONNAIRE:",
    ...QUESTIONNAIRE.map((q) => `[${q.q_id}] ${q.question} weight ${q.weight}${q.is_knockout ? ", KNOCKOUT" : ""}`),
  ].join("\n");
}

export function vendorDirectory(): string {
  return VENDORS.map((v) => `${v.vendor_id} ${v.vendor_name} — ${v.city}, ${v.distance_km} km, preferred channel ${v.channel_label}, Q4 FY26: ${v.q4_participation}`).join("\n");
}

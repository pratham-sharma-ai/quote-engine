// Company A (anonymised eastern India biscuit maker) — synthetic ground-truth seed.
// All SKUs, baselines, vendors and quotes are illustrative.
import type {
  HistoricalEvent,
  HistoricalEventVendor,
  HistoricalQuote,
  KgDefinition,
  KgDocument,
  KgRule,
  Plant,
  QuestionnaireItem,
  QuestionnaireResponse,
  Sku,
  Vendor,
} from "@/lib/types";

export const EVENT_ID = "RFX-CA-2027-Q1-COR";
export const EVENT_NAME = "Q1 FY27 Corrugated Master Cartons & Display Shippers — East Hub";
export const Q4_EVENT_ID = "RFX-CA-2026-Q4-COR";
export const COMPANY_NAME = "Company A";
export const COMPANY_DESC = "an anonymised biscuit maker in eastern India";
export const TREASURY_FX_INR_PER_USD = 86.4;
export const CONCENTRATION_CAP = 0.55;
export const AWARD_MEMO_THRESHOLD_INR = 3_00_00_000;

const P1: Plant = "Plant 1 (Howrah)";
const P2: Plant = "Plant 2 (Howrah)";

// [id, product, category, boxType, dims, ply, gsm, reqBF, q4SpecBF, wtKg, qty, plant, q4Rate, special]
type Row = [string, string, string, string, string, number, string, number, number, number, number, Plant, number, string | null];
const UPG = "RULE-SPEC-01";
const G3 = "150/120/150";
const G5 = "150/120/120/120/150";
const GR = "180/120/150/120/180";
const ROWS: Row[] = [
  ["CA-COR-001", "Cream Cracker 200g (24x200g MC)", "Crackers", "RSC Master", "420×280×260", 3, G3, 18, 18, 0.42, 110000, P1, 17.6, null],
  ["CA-COR-002", "Cream Cracker 400g Family (16x400g MC)", "Crackers", "RSC Master", "460×310×290", 3, G3, 18, 18, 0.51, 68000, P1, 20.9, null],
  ["CA-COR-003", "Herbs Cracker 200g (24x200g MC)", "Crackers", "RSC Master", "420×280×260", 3, G3, 18, 18, 0.42, 58000, P2, 17.9, null],
  ["CA-COR-004", "Spiced Cracker 200g (24x200g MC)", "Crackers", "RSC Master", "410×275×255", 3, G3, 18, 18, 0.41, 45000, P2, 17.4, null],
  ["CA-COR-005", "Cream Cracker Rs.10 Pouch (120x45g MC)", "Crackers", "RSC Master", "485×330×310", 5, G5, 20, 20, 0.61, 95000, P1, 26.8, null],
  ["CA-COR-006", "Marie 250g (24x250g MC)", "Marie & Digestive", "RSC Master", "440×295×270", 3, G3, 18, 18, 0.45, 120000, P1, 18.9, null],
  ["CA-COR-007", "Marie 300g Economy (20x300g MC)", "Marie & Digestive", "RSC Master", "455×305×280", 3, G3, 18, 18, 0.48, 82000, P1, 20.2, null],
  ["CA-COR-008", "Sugar-Free Marie 200g (24x200g MC)", "Marie & Digestive", "RSC Master", "415×275×250", 3, G3, 18, 18, 0.41, 36000, P2, 18.2, null],
  ["CA-COR-009", "Digestive 250g (24x250g MC)", "Marie & Digestive", "RSC Master", "445×295×275", 3, G3, 18, 18, 0.46, 42000, P2, 19.6, null],
  ["CA-COR-010", "Milk Biscuit Rs.5 Value (144x35g MC)", "Marie & Digestive", "RSC Master", "470×320×295", 5, G5, 20, 20, 0.57, 88000, P1, 25.1, null],
  ["CA-COR-011", "Ginger Cookie 250g (24x250g MC)", "Cookies & Savoury", "RSC Master", "445×295×270", 3, G3, 18, 18, 0.46, 78000, P1, 19.2, null],
  ["CA-COR-012", "Ginger Cookie Rs.10 (120x50g MC)", "Cookies & Savoury", "RSC Master", "475×325×300", 5, G5, 20, 20, 0.59, 64000, P2, 25.8, null],
  ["CA-COR-013", "Sweet & Salty Cracker 180g (24x180g MC)", "Cookies & Savoury", "RSC Master", "425×285×260", 3, G3, 18, 18, 0.43, 70000, P1, 18.1, null],
  ["CA-COR-014", "Sweet & Salty Family 700g (12x700g MC)", "Cookies & Savoury", "RSC Master", "505×345×320", 5, G5, 20, 20, 0.67, 48000, P2, 29.2, null],
  ["CA-COR-015", "Saunf Cracker 180g (24x180g MC)", "Cookies & Savoury", "RSC Master", "425×285×260", 3, G3, 18, 18, 0.43, 38000, P2, 18.3, null],
  ["CA-COR-016", "Butter Rusk 200g (20x200g Heavy MC)", "Rusk", "Heavy RSC", "520×360×310", 5, GR, 22, 18, 0.74, 85000, P1, 32.4, UPG],
  ["CA-COR-017", "Milk Rusk 200g (20x200g Heavy MC)", "Rusk", "Heavy RSC", "520×360×310", 5, GR, 22, 18, 0.74, 72000, P1, 32.6, UPG],
  ["CA-COR-018", "Premium Rusk 300g (16x300g Heavy MC)", "Rusk", "Heavy RSC", "545×375×330", 5, "180/140/150/120/180", 22, 18, 0.8, 54000, P2, 35.4, UPG],
  ["CA-COR-019", "Cake Rusk 150g (24x150g Heavy MC)", "Rusk", "Heavy RSC", "495×340×295", 5, GR, 22, 18, 0.68, 40000, P2, 30.2, UPG],
  ["CA-COR-020", "Sugar-Free Rusk 200g (20x200g Heavy MC)", "Rusk", "Heavy RSC", "510×355×305", 5, GR, 22, 18, 0.72, 28000, P1, 31.9, UPG],
  ["CA-COR-021", "Fruit Cake Slice 40g Die-Cut Display", "Cakes & Rolls", "Die-Cut Display", "285×195×120", 3, "180/120/150", 20, 20, 0.26, 95000, P2, 13.4, "RULE-SPEC-02"],
  ["CA-COR-022", "Choco Cake Slice 40g Die-Cut Display", "Cakes & Rolls", "Die-Cut Display", "285×195×120", 3, "180/120/150", 20, 20, 0.26, 105000, P2, 13.6, "RULE-SPEC-02"],
  ["CA-COR-023", "Milk Cake Slice 40g Die-Cut Display", "Cakes & Rolls", "Die-Cut Display", "285×195×120", 3, "180/120/150", 20, 20, 0.26, 68000, P1, 13.5, "RULE-SPEC-02"],
  ["CA-COR-024", "Cake Slice Master Shipper (12x Display)", "Cakes & Rolls", "Heavy RSC", "585×405×380", 5, "180/140/150/120/180", 22, 18, 0.86, 32000, P2, 37.8, UPG],
  ["CA-COR-025", "Cream Roll 50g (48x50g MC)", "Cakes & Rolls", "RSC Master", "495×340×310", 5, G5, 20, 20, 0.63, 48000, P1, 27.9, null],
  ["CA-COR-026", "Butter Cookies 200g (18x200g MC)", "Specialty & Export", "RSC Master", "485×330×295", 5, "180/120/140/120/180", 22, 22, 0.61, 36000, P1, 27.4, null],
  ["CA-COR-027", "Choco Wafers 120g (36x120g MC)", "Specialty & Export", "RSC Master", "470×320×285", 5, "150/120/140/120/150", 20, 20, 0.58, 40000, P2, 26.2, null],
  ["CA-COR-028", "Savoury Bhujia 200g (30x200g MC)", "Specialty & Export", "RSC Master", "495×340×305", 5, "150/120/140/120/150", 20, 20, 0.65, 35000, P2, 28.8, null],
  ["CA-COR-029", "Export High-ECT 7-Ply Container Carton", "Specialty & Export", "7-Ply Export", "600×400×390", 7, "200/140/150/140/150/140/200", 28, 28, 1.15, 22000, P1, 54.5, null],
  ["CA-COR-030", "5-Ply Inner Corrugated Partition Pad Set", "Specialty & Export", "Partition Set", "340×240 (6-slot)", 5, "120/100/120/100/120", 18, 18, 0.14, 160000, P1, 6.3, null],
];

export const SKUS: Sku[] = ROWS.map(([sku_id, product_name, category, box_type, dimensions_mm, ply, gsm_spec, required_bf, q4_spec_bf, weight_kg, quarterly_qty, plant, q4_baseline_inr, special_rule_id]) => ({
  sku_id,
  product_name,
  category,
  box_type,
  dimensions_mm,
  ply,
  gsm_spec,
  required_bf,
  q4_spec_bf,
  weight_kg,
  quarterly_qty,
  plant,
  q4_baseline_inr,
  est_qtr_spend_inr: Math.round(q4_baseline_inr * quarterly_qty),
  special_rule_id,
}));

export const SKU_BY_ID = new Map(SKUS.map((s) => [s.sku_id, s]));

export const VENDORS: Vendor[] = [
  {
    vendor_id: "VND-BENGAL", vendor_name: "Bengal Corrugators Pvt. Ltd.", short_name: "Bengal", city: "Howrah",
    preferred_channel: "email", channel_label: "Email", distance_km: 18, payment_days: 45, quality_score: 95,
    knockout_failed: false, qualification_status: "PASS", rebate_threshold_inr: 0, rebate_pct: 0, stereo_fee_per_sku_inr: 0,
    plant2_surcharge_inr: 0, freight_terms: "delivered", sample_file: "bengal-corrugators-quote.xlsx", q4_participation: "QUOTED",
  },
  {
    vendor_id: "VND-EASTERN", vendor_name: "Eastern Packwell Industries", short_name: "Eastern", city: "Dankuni",
    preferred_channel: "email", channel_label: "Email (after WhatsApp/call nudge)", distance_km: 28, payment_days: 45, quality_score: 87,
    knockout_failed: false, qualification_status: "CONDITIONAL", rebate_threshold_inr: 1_10_00_000, rebate_pct: 0.035, stereo_fee_per_sku_inr: 4500,
    plant2_surcharge_inr: 0.65, freight_terms: "delivered", sample_file: "eastern-packwell-proposal.pdf", q4_participation: "NO_RESPONSE",
  },
  {
    vendor_id: "VND-SURYA", vendor_name: "Surya Kraft & Cartons", short_name: "Surya", city: "Jamshedpur",
    preferred_channel: "email", channel_label: "Email (after WhatsApp/call nudge)", distance_km: 230, payment_days: 60, quality_score: 80,
    knockout_failed: false, qualification_status: "PASS", rebate_threshold_inr: 0, rebate_pct: 0, stereo_fee_per_sku_inr: 0,
    plant2_surcharge_inr: 0, freight_terms: "delivered", sample_file: "surya-kraft-commercial.docx", q4_participation: "NO_RESPONSE",
  },
  {
    vendor_id: "VND-GANESH", vendor_name: "Shree Ganesh Box Works", short_name: "Ganesh", city: "Sankrail, Howrah",
    preferred_channel: "whatsapp", channel_label: "WhatsApp", distance_km: 10, payment_days: 15, quality_score: 33,
    knockout_failed: true, qualification_status: "FAIL", rebate_threshold_inr: 0, rebate_pct: 0, stereo_fee_per_sku_inr: 0,
    plant2_surcharge_inr: 0, freight_terms: "ex_works", sample_file: "shree-ganesh-ratecard-whatsapp.jpg", q4_participation: "NOT_INVITED_NO_EMAIL",
  },
  {
    vendor_id: "VND-HOOGHLY", vendor_name: "Hooghly Packaging Co.", short_name: "Hooghly", city: "Bandel, Hooghly",
    preferred_channel: "voice_whatsapp", channel_label: "Voice Call + WhatsApp", distance_km: 65, payment_days: 45, quality_score: 90,
    knockout_failed: false, qualification_status: "PASS", rebate_threshold_inr: 0, rebate_pct: 0, stereo_fee_per_sku_inr: 0,
    plant2_surcharge_inr: 0, freight_terms: "extra_beyond_40km", sample_file: "hooghly-call-and-whatsapp.txt", q4_participation: "QUOTED",
  },
];

export const VENDOR_BY_ID = new Map(VENDORS.map((v) => [v.vendor_id, v]));

/** East Hub freight benchmark by distance band (RULE-NORM-03). */
export const FREIGHT_BANDS = { upTo40km: 0.9, beyond40km: 1.8 } as const;

export const QUESTIONNAIRE: QuestionnaireItem[] = [
  { q_id: "Q1", question: "Active GSTIN, PAN & valid Pollution Control consent (WB/JH)?", weight: 10, is_knockout: true, kg_rule_ref: "DEF-QUALIFIED-VENDOR" },
  { q_id: "Q2", question: "Food-grade water-based flexo ink & FSSAI indirect-contact compliance cert attached?", weight: 20, is_knockout: true, kg_rule_ref: "DOC-SOP-PKG-04 §5.0" },
  { q_id: "Q3", question: "In-house or NABL-accredited BF / ECT / Cobb lab test reports?", weight: 15, is_knockout: true, kg_rule_ref: "DOC-QA-LOG-26" },
  { q_id: "Q4", question: "Monsoon moisture-barrier liner compliance (Cobb ≤ 35 gsm/30 min)?", weight: 15, is_knockout: false, kg_rule_ref: "RULE-SPEC-01" },
  { q_id: "Q5", question: "In-house flatbed die-cutter for Cake Slice display trays (021–023)?", weight: 10, is_knockout: false, kg_rule_ref: "RULE-SPEC-02" },
  { q_id: "Q6", question: "Capacity & OTIF track record (≥ 95% over last 4 quarters, surge +25% festive)?", weight: 10, is_knockout: false, kg_rule_ref: "DOC-VND-DIR" },
  { q_id: "Q7", question: "Dedicated gate-delivered fleet to Plant 1 & Plant 2 (Howrah) within 48 hrs?", weight: 10, is_knockout: false, kg_rule_ref: "DOC-FIN-POL-12" },
  { q_id: "Q8", question: "Credit terms (45 days standard, 60 days preferred) & quarterly rate lock?", weight: 10, is_knockout: false, kg_rule_ref: "DOC-FIN-POL-12" },
];

/** What counts as met / partly / not met. The AI matches evidence to these; it never awards points itself. */
export const QUESTION_RULES: Record<string, string> = {
  Q1: "Met if the vendor states GSTIN and PAN are active and the pollution consent runs past June 2027. The vendor's own statement is enough.",
  Q2: "Met only if an ink certificate is attached and valid for all of April to June 2027. Unsure if it expires before or during that time. Not met if none is attached.",
  Q3: "Met if a test report from an in-house or accredited lab is attached. Not met if there is no report.",
  Q4: "Met if the attached report shows Cobb of 35 gsm or less. Not met if it shows more, or no number is known, whatever the vendor claims.",
  Q5: "Met if the vendor states it has its own flatbed die-cutter. Partly if outsourced. Not met if none. The vendor's own statement is enough.",
  Q6: "Met if on-time-in-full is 95% or more with festive capacity of +25%. Partly if on-time is 90% to 94%. Not met below 90%. The vendor's own statement is enough.",
  Q7: "Met if own fleet delivers to the gate within 48 hours. Partly if a hired transporter delivers, or the vendor can arrange a truck. Not met if we must collect.",
  Q8: "Met if credit is 45 days or more and rates hold for the quarter. Partly if 30 to 44 days. Not met below 30 days.",
};
/** Share of a question's weight earned by each status. */
export const STATUS_POINTS = { met: 1, partly: 0.5, unsure: 0.5, not_met: 0 } as const;

// [qId, [answer, score, passedKnockout] for Bengal, Eastern, Surya, Ganesh, Hooghly]
type Ans = [string, number, boolean?];
const QA: [string, Ans, Ans, Ans, Ans, Ans][] = [
  ["Q1", ["Pass", 10], ["Pass", 10], ["Pass", 10], ["Pass", 10], ["Pass", 10]],
  ["Q2", ["Yes", 20], ["Yes", 20], ["Yes", 20], ["NO — Pending", 0, false], ["Yes", 20]],
  ["Q3", ["In-house", 15], ["NABL", 15], ["In-house", 12], ["None", 0, false], ["In-house", 14]],
  ["Q4", ["Yes", 14], ["Partial — BF-18 risk", 9], ["Yes", 12], ["Unverified", 6], ["Yes", 13]],
  ["Q5", ["Yes", 10], ["Yes", 10], ["NO", 0], ["Outsourced", 4], ["Yes", 10]],
  ["Q6", ["97%", 9], ["94%", 8], ["96%", 9], ["88%", 6], ["95%", 9]],
  ["Q7", ["Own 8 trucks", 9], ["Own 6 trucks", 8], ["3PL JH-WB", 7], ["Local tempo", 5], ["Ex-works Bandel >40 km", 6]],
  ["Q8", ["45d", 8], ["45d", 7], ["60d", 10], ["15d cash", 2], ["45d", 8]],
];
const QA_VENDORS = ["VND-BENGAL", "VND-EASTERN", "VND-SURYA", "VND-GANESH", "VND-HOOGHLY"];

export const QUESTIONNAIRE_RESPONSES: QuestionnaireResponse[] = QA.flatMap(([q_id, ...answers]) =>
  answers.map(([answer, score, passed], i) => ({
    vendor_id: QA_VENDORS[i],
    q_id,
    answer,
    score,
    passed_knockout: passed !== false,
    evidence_note: `${q_id} response from ${QA_VENDORS[i]} questionnaire`,
  })),
);

export const KG_DOCUMENTS: KgDocument[] = [
  {
    doc_id: "DOC-SOP-PKG-04", title: "Corrugated Spec & East-India Monsoon Humidity Standard", doc_type: "SOP", version: "v3.2",
    summary: "Spec minimums for fragile SKUs, die-cut displays and food-grade ink.",
    excerpt: "§3.2 Fragile SKUs (Rusk 5-ply, Cake Slice master) require minimum BF-22, virgin top liner, Cobb moisture ≤ 35 gsm/30 min for May–Oct transit. §4.1 Die-cut display trays (Cake Slice 40g) require in-house flatbed die-cutting (±1 mm creasing tolerance). §5.0 Food-grade water-based flexo ink mandatory.",
  },
  {
    doc_id: "DOC-PO-Q4FY26", title: "Q4 FY26 Master Rate Contract (RFX-CA-2026-Q4-COR, PO #CA/E/4412)", doc_type: "Historical Contract", version: "Q4 FY26",
    summary: "30-SKU baseline unit rates; total ₹4,23,80,000.",
    excerpt: "Full 30-SKU baseline unit rates. Total = ₹4,23,80,000. Basis: gate-delivered Plant 1 / Plant 2 (Howrah), ex-GST 12%, 45-day credit. Rusk (016–020) and Cake Slice master (024) priced on BF-18 spec. Only Bengal & Hooghly quoted via email in Q4 FY26.",
  },
  {
    doc_id: "DOC-QA-LOG-26", title: "East Hub Plant Quality & Transit Breakage Report (FY26)", doc_type: "QA Log", version: "FY26",
    summary: "BF-18 Rusk cartons suffered 4.2% monsoon crush damage; BF-22 mandated from Q1 FY27.",
    excerpt: "Q4 FY26 Rusk cartons (CA-COR-016..020) were spec'd at BF-18 (supplied to spec by incumbent Hooghly Packaging). During monsoon shipments to Assam & Bihar, those BF-18 cartons suffered 4.2% crush damage vs 1.1% target → DOC-SOP-PKG-04 v3.2 (RULE-SPEC-01) upgrades Q1 FY27 Rusk to mandatory BF-22 + lab verification.",
  },
  {
    doc_id: "DOC-FIN-POL-12", title: "Procurement DoA, Credit Terms & Treasury FX Policy", doc_type: "Finance Policy", version: "v12",
    summary: "Treasury FX ₹86.40/USD, 55% vendor cap, award memo above ₹3 Cr, 45-day credit.",
    excerpt: "§2.4 Fixed Treasury planning FX: 1 USD = ₹86.40. §5.1 Vendor concentration cap: max 55% of quarterly category spend to any single vendor. §6.2 Awards > ₹3.0 Cr require CFO/VP Procurement Award Memo with override audit trail. Standard credit: 45 days.",
  },
  {
    doc_id: "DOC-VND-DIR", title: "Approved East Hub Vendor Master & Channel Registry", doc_type: "Vendor Master", version: "Dec 2026",
    summary: "Vendor IDs, godown distance, preferred channel, Q4 participation, capability flags.",
    excerpt: "Bengal (Howrah, 18 km, email) · Eastern (Dankuni, 28 km, email) · Surya (Jamshedpur, 230 km, email) · Ganesh (Sankrail, ~10 km from Plant 2 / ~24 km from Plant 1, WhatsApp only, no email) · Hooghly (Bandel, ~65 km, voice + WhatsApp).",
  },
];

export const KG_DEFINITIONS: KgDefinition[] = [
  {
    def_id: "DEF-LANDED-COST", name: "Normalized Landed Unit Cost (INR/box, ex-GST)",
    formula: "base_inr_per_box + stereo_fee / sku_quarterly_qty + gate_freight_inr_per_box − conditional_rebate (award-level)",
    description: "Single comparable ₹/box at the plant gate. GST (12%, ITC-eligible) tracked separately.", source_doc_id: "DOC-FIN-POL-12",
  },
  {
    def_id: "DEF-BOX-WEIGHT", name: "Canonical Corrugated Box Weight (kg)",
    formula: "(sheet_area_m2 × effective_fluted_gsm) / 1000, locked per SKU",
    description: "Engineering-master weight used for ₹/kg → ₹/box conversion; prevents supplier weight-gaming.", source_doc_id: "DOC-SOP-PKG-04",
  },
  {
    def_id: "DEF-QUALIFIED-VENDOR", name: "Quality-Cleared Vendor",
    formula: "questionnaire_score ≥ 75 AND zero knockout failures",
    description: "Knockouts: food-grade ink compliance, BF/ECT test capability, active GSTIN.", source_doc_id: "DOC-VND-DIR",
  },
];

export const KG_RULES: KgRule[] = [
  { rule_id: "RULE-SPEC-01", category: "Spec Guardrail", summary: "Fragile SKUs (CA-COR-016..020 Rusk 5-ply, CA-COR-024 Cake Slice master) require BF ≥ 22. Lower BF quoted = hard SPEC_DEVIATION.", enforcement: "Auto-flagged; blocks silent award", source_doc_ids: "DOC-SOP-PKG-04,DOC-QA-LOG-26", threshold_json: '{"min_bf":22}' },
  { rule_id: "RULE-SPEC-02", category: "Capability", summary: "Die-cut Cake Slice displays (CA-COR-021..023) require an in-house flatbed die-cutter.", enforcement: "Hard filter on missing/outsourced capability", source_doc_ids: "DOC-SOP-PKG-04", threshold_json: null },
  { rule_id: "RULE-NORM-01", category: "Normalization", summary: "₹/kg quotes convert via quoted_rate_per_kg × sku.weight_kg.", enforcement: "Deterministic", source_doc_ids: "DOC-SOP-PKG-04", threshold_json: null },
  { rule_id: "RULE-NORM-02", category: "Normalization", summary: "₹/100 pcs ÷ 100; ₹/bundle (25 pcs) ÷ 25; USD/1000 pcs → (rate / 1000) × 86.40.", enforcement: "Deterministic", source_doc_ids: "DOC-FIN-POL-12", threshold_json: '{"fx_inr_per_usd":86.4}' },
  { rule_id: "RULE-NORM-03", category: "Freight & Delivery", summary: '"Freight extra" / ex-godown never defaults to ₹0: East Hub benchmark ₹0.90/box up to 40 km, ₹1.80/box beyond 40 km, flagged PENDING_REVIEW. Also captures plant-specific surcharges (e.g., ₹0.65/box Plant 2).', enforcement: "Deterministic + buyer review", source_doc_ids: "DOC-FIN-POL-12", threshold_json: '{"upTo40km":0.9,"beyond40km":1.8}' },
  { rule_id: "RULE-NORM-04", category: "Historical Fallback", summary: '"Same as last year" resolves to the vendor\'s own Q4 FY26 quote (else the DOC-PO-Q4FY26 rate) and flags HISTORICAL_FALLBACK.', enforcement: "Deterministic lookup + buyer review", source_doc_ids: "DOC-PO-Q4FY26", threshold_json: null },
  { rule_id: "RULE-NORM-05", category: "Setup Fees & Rebates", summary: "One-time stereo/die charges amortize over quarterly SKU qty. Conditional volume rebates apply only if the vendor's awarded spend ≥ threshold.", enforcement: "Deterministic + award check", source_doc_ids: "DOC-FIN-POL-12", threshold_json: null },
  { rule_id: "RULE-TRUST-01", category: "Trust Gate", summary: "confidence < 0.85, > ±15% vs Q4, > ±10% vs peer median, inferred freight, FX conversion, bundle conversion, historical fallback or spec deviation → buyer must Approve / Override / Waive before award lock.", enforcement: "Deterministic + audit log", source_doc_ids: "DOC-FIN-POL-12", threshold_json: '{"min_confidence":0.85,"q4_band":0.15,"peer_band":0.10}' },
  { rule_id: "RULE-AWARD-01", category: "Risk Cap", summary: "No single vendor may exceed 55% of total East Hub quarterly corrugated spend.", enforcement: "Award scenarios + memo", source_doc_ids: "DOC-FIN-POL-12", threshold_json: '{"cap":0.55}' },
  { rule_id: "RULE-AWARD-02", category: "Qualification", summary: "Vendors scoring < 75/100 or failing a knockout cannot receive primary line awards without VP waiver.", enforcement: "L1 qualified scenarios", source_doc_ids: "DOC-VND-DIR", threshold_json: '{"min_score":75}' },
  { rule_id: "RULE-AWARD-03", category: "Governance", summary: "Events > ₹3.0 Cr require a CFO/VP Award Justification Memo citing rules, SQL outputs and buyer overrides.", enforcement: "Stage 4 memo", source_doc_ids: "DOC-FIN-POL-12", threshold_json: '{"memo_above_inr":30000000}' },
];

// ---------- Q4 FY26 history (cross-quarter memory) ----------
const BENGAL_WON = new Set(["001", "002", "003", "004", "006", "007", "008", "009", "011", "013", "015", "021", "022", "023"].map((n) => `CA-COR-${n}`));

export const HISTORICAL_EVENTS: HistoricalEvent[] = [
  { event_id: Q4_EVENT_ID, event_name: "Q4 FY26 East Hub Corrugated", quarter: "Q4 FY26", channels_used: "email_only", invited_count: 4, quoted_count: 2, total_awarded_inr: 42380000 },
];

export const HISTORICAL_EVENT_VENDORS: HistoricalEventVendor[] = [
  { event_id: Q4_EVENT_ID, vendor_id: "VND-BENGAL", participation_status: "QUOTED", channel_attempted: "email", lines_quoted: 30, lines_won: 14 },
  { event_id: Q4_EVENT_ID, vendor_id: "VND-HOOGHLY", participation_status: "QUOTED", channel_attempted: "email", lines_quoted: 30, lines_won: 16 },
  { event_id: Q4_EVENT_ID, vendor_id: "VND-EASTERN", participation_status: "NO_RESPONSE", channel_attempted: "email", lines_quoted: 0, lines_won: 0 },
  { event_id: Q4_EVENT_ID, vendor_id: "VND-SURYA", participation_status: "NO_RESPONSE", channel_attempted: "email", lines_quoted: 0, lines_won: 0 },
  { event_id: Q4_EVENT_ID, vendor_id: "VND-GANESH", participation_status: "NOT_INVITED_NO_EMAIL", channel_attempted: "none", lines_quoted: 0, lines_won: 0 },
];

const round2 = (n: number) => Math.round(n * 100) / 100;
/** Deterministic 0..1 hash so seeded numbers never change between runs. */
export const h01 = (i: number, salt: number) => ((i * 7919 + salt * 104729) % 1000) / 1000;

export const HISTORICAL_QUOTES: HistoricalQuote[] = SKUS.flatMap((s, i) => {
  const bengalWon = BENGAL_WON.has(s.sku_id);
  const runnerUp = round2(s.q4_baseline_inr * (1.028 + 0.017 * h01(i, 3)));
  return [
    { event_id: Q4_EVENT_ID, sku_id: s.sku_id, vendor_id: "VND-BENGAL", landed_inr: bengalWon ? s.q4_baseline_inr : runnerUp, won_line: bengalWon },
    { event_id: Q4_EVENT_ID, sku_id: s.sku_id, vendor_id: "VND-HOOGHLY", landed_inr: bengalWon ? runnerUp : s.q4_baseline_inr, won_line: !bengalWon },
  ];
});

// ---------- Integrity checks (run by scripts/verify-engine.ts) ----------
export function seedIntegrity() {
  const total = SKUS.reduce((a, s) => a + s.est_qtr_spend_inr, 0);
  const boxes = SKUS.reduce((a, s) => a + s.quarterly_qty, 0);
  const p1 = SKUS.filter((s) => s.plant === P1).reduce((a, s) => a + s.est_qtr_spend_inr, 0);
  const p2Qty = SKUS.filter((s) => s.plant === P2).reduce((a, s) => a + s.quarterly_qty, 0);
  const qScores = Object.fromEntries(
    QA_VENDORS.map((v) => [v, QUESTIONNAIRE_RESPONSES.filter((r) => r.vendor_id === v).reduce((a, r) => a + r.score, 0)]),
  );
  return { total, boxes, p1, p2: total - p1, p1Pct: p1 / total, p2Qty, qScores, bengalWon: BENGAL_WON.size };
}

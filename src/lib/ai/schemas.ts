// Zod schemas for every AI call. One definition constrains Claude (as JSON Schema)
// and validates its reply (as Zod).
import { z } from "zod";
import { SKUS } from "@/data/company-seed";

const SKU_IDS = SKUS.map((s) => s.sku_id) as [string, ...string[]];

export function jsonSchemaOf(schema: z.ZodType): object {
  const js = z.toJSONSchema(schema) as Record<string, unknown>;
  delete js.$schema;
  return js;
}

// ---------------------------------------------------------------- extraction
export const RawUomEnum = z.enum(["per_box", "per_100_pcs", "per_bundle_25", "per_kg", "usd_per_1000", "same_as_q4", "missing"]);

export const ExtractedLineSchema = z.object({
  sku_id: z.enum(SKU_IDS).describe("Buyer SKU this line maps to"),
  document_label: z.string().describe("Item label exactly as written in the vendor document"),
  raw_value: z.number().nullable().describe("Number exactly as written, no conversion. null if same_as_q4 or missing"),
  raw_uom: RawUomEnum.describe("Unit exactly as quoted"),
  raw_currency: z.enum(["INR", "USD"]),
  extracted_bf: z.number().nullable().describe("Burst factor stated for this line, null if not stated"),
  extracted_ply: z.number().nullable(),
  confidence: z.number().describe("0-1. Below 0.85 if smudged, ambiguous, inferred mapping, or unclear unit"),
  alternative_readings: z.array(z.number()).describe("Other plausible readings: smudged digits, struck-out values"),
  source_location: z.string().describe("Page, sheet/row, paragraph or timestamp"),
  source_excerpt: z.string().describe("Short verbatim excerpt supporting the value"),
});

export const ExtractedTermsSchema = z.object({
  freight_basis: z.enum(["delivered", "extra_beyond_distance", "ex_works", "unclear"]),
  freight_note: z.string().describe("Verbatim freight wording"),
  plant2_surcharge_inr_per_box: z.number().nullable().describe("Extra ₹/box only for Plant 2 deliveries, if stated"),
  stereo_fee_per_sku_inr: z.number().nullable().describe("One-time stereo/plate/die charge per SKU, if stated"),
  rebate_pct: z.number().nullable().describe("Volume rebate in percent (3.5 means 3.5%), if stated"),
  rebate_threshold_inr: z.number().nullable().describe("Minimum awarded value for the rebate, in rupees"),
  payment_days: z.number().nullable(),
  prompt_discount_pct: z.number().nullable(),
  validity: z.string().nullable(),
  spec_notes: z.array(z.string()).describe("Any statement about board grade / BF / spec"),
  other_notes: z.array(z.string()),
});

export const ExtractionSchema = z.object({
  vendor_name_on_document: z.string(),
  document_summary: z.string().describe("One sentence on what the document is"),
  lines: z.array(ExtractedLineSchema).describe("Exactly one entry per buyer SKU (30)"),
  terms: ExtractedTermsSchema,
  footnotes: z.array(z.object({ text: z.string(), location: z.string() })).describe("Every footnote / fine print, verbatim"),
});
export type Extraction = z.infer<typeof ExtractionSchema>;
export type ExtractedTerms = z.infer<typeof ExtractedTermsSchema>;

// ---------------------------------------------------------------- copilot
const Cited = z.array(z.string()).describe("Rule/doc/definition IDs, e.g. RULE-SPEC-01, DOC-QA-LOG-26");

export const CopilotClarifySchema = z.object({
  understanding: z.string().describe("One or two sentences restating the need"),
  questions: z.array(z.object({
    id: z.string(),
    question: z.string(),
    why_it_matters: z.string(),
    citations: Cited,
    options: z.array(z.string()).describe("2-4 quick-reply choices; first is the recommended default"),
  })),
});
export type CopilotClarify = z.infer<typeof CopilotClarifySchema>;

export const CopilotGenerateSchema = z.object({
  title: z.string(),
  scope_summary: z.string(),
  sections: z.array(z.object({ heading: z.string(), body: z.string(), citations: Cited })),
  commercial_clauses: z.array(z.object({ clause: z.string(), citations: Cited })),
  questionnaire_focus: z.array(z.object({ q_id: z.string(), emphasis: z.string(), citations: Cited })),
  spec_overrides: z.array(z.object({ sku_ids: z.array(z.enum(SKU_IDS)), field: z.string(), value: z.string(), citations: Cited })),
  vendor_invites: z.array(z.object({ vendor_id: z.string(), channel: z.string(), reason: z.string() })),
  edge_cases: z.array(z.object({ risk: z.string(), handling: z.string(), citations: Cited })),
});
export type CopilotGenerate = z.infer<typeof CopilotGenerateSchema>;

/** One spoken change to a drafted RFx. null / empty means "leave as is". */
export const CopilotReviseSchema = z.object({
  reply: z.string().describe("One or two short sentences to the buyer saying what changed, or answering the question"),
  scope_summary: z.string().nullable(),
  commercial_clauses: z.array(z.object({ clause: z.string(), citations: Cited })).nullable().describe("The FULL new list of terms if any term changed, else null"),
  questionnaire_add: z.array(z.object({ question: z.string(), must_pass: z.boolean() })),
  questionnaire_remove: z.array(z.string()).describe("q_id values to remove"),
  line_changes: z.array(z.object({ sku_id: z.enum(SKU_IDS), quarterly_qty: z.number().nullable(), remove: z.boolean() })),
});
export type CopilotRevise = z.infer<typeof CopilotReviseSchema>;

// ---------------------------------------------------------------- questionnaire replies + attached documents
export const QualitySchema = z.object({
  answers: z.array(z.object({
    q_id: z.enum(["Q1", "Q2", "Q3", "Q4", "Q5", "Q6", "Q7", "Q8"]),
    answer: z.string().describe("The vendor's answer in max 6 words"),
    status: z.enum(["met", "partly", "not_met", "unsure"]),
    reason: z.string().describe("One short sentence: why this status, naming the evidence"),
    source_file: z.string().describe("File name the evidence came from"),
    source_excerpt: z.string().describe("Short verbatim excerpt"),
  })).describe("Exactly one entry per question"),
  documents: z.array(z.object({
    file: z.string(), what_it_is: z.string().describe("Max 6 words"),
    valid_until: z.string().nullable().describe("Expiry date as YYYY-MM-DD, null if none is printed"), concern: z.string().nullable().describe("One short sentence if anything is wrong or contradicts the vendor's own answers, else null"),
  })),
});
export type Quality = z.infer<typeof QualitySchema>;

// ---------------------------------------------------------------- vendor follow-up
export const ClarifyDraftSchema = z.object({
  channel: z.enum(["email", "whatsapp", "call_script"]),
  subject: z.string().nullable(),
  message: z.string(),
  asks: z.array(z.object({ sku_ids: z.array(z.string()), question: z.string(), reason_flag: z.string() })),
  tone_note: z.string(),
});
export type ClarifyDraft = z.infer<typeof ClarifyDraftSchema>;

// ---------------------------------------------------------------- analyst
export const AnalystSqlSchema = z.object({
  sql: z.string().describe("ONE read-only SQLite SELECT or WITH query"),
  approach: z.string().describe("One sentence on how the query answers the question"),
  chart: z.object({ label_col: z.string(), value_cols: z.array(z.string()), title: z.string() }).nullable(),
});
export type AnalystSql = z.infer<typeof AnalystSqlSchema>;

export const AnalystSynthesisSchema = z.object({
  headline: z.string(),
  answer: z.string().describe("Plain-language answer, max 55 words, numbers only from the rows"),
  key_figures: z.array(z.object({ label: z.string(), value: z.string(), from_column: z.string() })),
  why: z.string().describe("The business meaning: why this matters for the award decision"),
  citations: Cited,
  caveats: z.array(z.string()),
});
export type AnalystSynthesis = z.infer<typeof AnalystSynthesisSchema>;

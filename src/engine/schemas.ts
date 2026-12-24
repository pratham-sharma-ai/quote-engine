// One definition per AI call: it constrains Claude's reply (JSON Schema) and checks it (Zod).
import { z } from "zod";

const n = z.number().nullable();
const s = z.string().nullable();

export const CopilotSchema = z.object({
  reply: z.string().describe("What you did and, if needed, ONE question. Max 45 words."),
  options: z.array(z.string()).describe("0-3 short answers the buyer can click, for the question asked. Empty if no question."),
  title: s, scope: s.describe("Max 2 sentences, written to vendors"),
  supply_from: s.describe("YYYY-MM-DD"), supply_to: s.describe("YYYY-MM-DD"), reply_by: s.describe("YYYY-MM-DD"),
  import_items: z.object({
    file: z.string(), sheet: z.string(), first_row: z.number().describe("First data row, using the row numbers shown"), last_row: z.number(), skip_rows: z.array(z.number()),
    name: z.string().describe("Column letter"), spec: z.array(z.string()).describe("Column letters that describe the item"),
    qty: s, unit: s, group: s.describe("Column with the site/plant/location"), last_price: s.describe("Column with the price paid last time, per single unit"), unit_weight_kg: s,
    unit_word: z.string().describe("Unit if there is no unit column, e.g. box, piece, kg"),
  }).nullable().describe("Copies rows from an uploaded table exactly. Always use this for a list in a file instead of retyping it."),
  add_items: z.array(z.object({ name: z.string(), spec: z.string(), qty: n, unit: z.string(), group: s, unit_weight_kg: n })),
  update_items: z.array(z.object({ item_ids: z.array(z.string()), name: s, spec: s.describe("Full new spec"), add_to_spec: s, qty: n, unit: s, group: s })),
  add_to_spec_by_row: z.array(z.object({ rows: z.array(z.number()), add_to_spec: z.string() })).describe("Adds a requirement to items being imported in this same reply, by their row number in the file"),
  remove_item_ids: z.array(z.string()),
  questions: z.array(z.object({ text: z.string(), must_pass: z.boolean(), points: z.number(), good_answer: z.string().describe("Exactly what counts as met, partly met and not met, and which document must prove it") })).nullable().describe("FULL new questionnaire, or null for no change"),
  terms: z.array(z.object({ text: z.string(), source: z.string().describe("'You said' or the file name it comes from") })).nullable().describe("FULL new list of terms, or null for no change"),
  add_vendors: z.array(z.object({ name: z.string(), channel: z.enum(["email", "whatsapp", "phone", "other"]), address: z.string().describe("Email or phone number if known, else empty"), note: z.string() })),
  remove_vendor_ids: z.array(z.string()),
  rules: z.object({
    currency: s.describe("ISO code"), fx: z.array(z.object({ currency: z.string(), rate: z.number() })), max_share_pct: n, min_score: n.describe("0-100"),
    notes: z.array(z.string()).describe("Internal buying rules that matter when comparing quotes, e.g. what to assume when freight is not stated"),
  }).nullable().describe("Internal rules, never shown to vendors. null for no change"),
});
export type Copilot = z.infer<typeof CopilotSchema>;

export const PriceReadSchema = z.object({
  lines: z.array(z.object({
    item_id: z.string(),
    state: z.enum(["quoted", "same_as_before", "not_quoted"]).describe("same_as_before only if they refer to a previous order or contract and write no number"),
    price: n.describe("The number exactly as written. No conversion."),
    currency: z.string().describe("ISO code as quoted"),
    per_qty: z.number().describe("How many units the price covers: per 100 = 100, bundle of 25 = 25, each = 1"),
    per_unit: z.enum(["item_unit", "kg", "other"]).describe("item_unit = pieces of the item as the buyer counts it"),
    unit_as_written: z.string(),
    spec_ok: z.enum(["yes", "no", "not_stated"]).describe("no = the vendor offers something different from or weaker than the buyer's spec. not_stated if they say nothing."),
    spec_note: z.string().describe("Empty unless spec_ok is no: what they offer instead, max 12 words"),
    confidence: z.number().describe("0-1. Below 0.85 when smudged, ambiguous, or you are unsure which item or unit it is"),
    other_readings: z.array(z.number()).describe("Other plausible readings of the price, struck-out values"),
    where: z.string().describe("Page, row, paragraph or time"),
    excerpt: z.string().describe("Short exact words from the file"),
    file: z.string(),
  })).describe("Exactly one entry per item listed"),
  charges: z.array(z.object({
    label: z.string().describe("e.g. Freight, Setup, Plate fee. Max 4 words"),
    kind: z.enum(["per_item_unit", "per_kg", "once_per_item", "once_total", "percent"]),
    amount: n.describe("null if they mention the charge but give no amount"), currency: z.string(),
    item_ids: z.array(z.string()).describe("Empty = every item"), only_group: s.describe("Set if it applies to one site/group only"),
    excerpt: z.string(), file: z.string(),
  })).describe("Every extra cost on top of the prices. Leave out normal tax that is charged on top."),
  rebate: z.object({ pct: z.number(), min_spend: z.number(), excerpt: z.string() }).nullable(),
  payment_days: n, valid_until: s, price_includes_tax: z.boolean().nullable(),
  other_notes: z.array(z.string()).describe("Other conditions the buyer must know. Max 12 words each"),
});
export type PriceRead = z.infer<typeof PriceReadSchema>;

export const QualityReadSchema = z.object({
  answers: z.array(z.object({
    question_id: z.string(), answer: z.string().describe("Max 7 words"), status: z.enum(["met", "partly", "not_met", "unsure", "no_answer"]),
    reason: z.string().describe("One short sentence naming the evidence"), excerpt: z.string(), file: z.string(),
  })),
  documents: z.array(z.object({ file: z.string(), what: z.string().describe("Max 6 words"), valid_until: s.describe("YYYY-MM-DD"), problem: s.describe("One short sentence if it is wrong or contradicts what the vendor says") })),
});
export type QualityRead = z.infer<typeof QualityReadSchema>;

export const FollowUpSchema = z.object({ message: z.string() });

export const SqlPlanSchema = z.object({
  what_if: z.object({
    drop_vendor_ids: z.array(z.string()), max_share_pct: n, no_share_limit: z.boolean(), allow_failed_vendors: z.boolean(),
    fx: z.array(z.object({ currency: z.string(), rate: z.number() })),
    price_changes: z.array(z.object({ vendor_id: s, item_ids: z.array(z.string()), only_quoted_per_kg: z.boolean(), only_currency: s, pct: z.number() })).describe("Empty item_ids = all items; vendor_id null = all vendors"),
    qty_changes: z.array(z.object({ item_ids: z.array(z.string()), pct: z.number() })),
  }).nullable().describe("Set when the question changes something. The engine recalculates everything and fills the tables ending in _if."),
  sql: z.string().describe("ONE read-only SQLite SELECT/WITH query"),
  approach: z.string().describe("One plain sentence"),
  chart: z.object({ label_col: z.string(), value_cols: z.array(z.string()), title: z.string() }).nullable(),
});
export type SqlPlan = z.infer<typeof SqlPlanSchema>;
export type WhatIf = NonNullable<SqlPlan["what_if"]>;

export const WrittenSchema = z.object({ headline: z.string().describe("Max 18 words"), answer: z.string().describe("Max 50 words. Numbers only from the rows."), watch_out: z.array(z.string()).describe("0-3 short cautions") });
export type Written = z.infer<typeof WrittenSchema>;

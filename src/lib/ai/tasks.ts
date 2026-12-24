// Server-only: the five real AI loops. Each call is schema-constrained and Zod-validated.
import { vendorSafe } from "../vendor-safe";
import type { z } from "zod";
import { QUESTION_RULES, QUESTIONNAIRE, VENDOR_BY_ID } from "@/data/company-seed";
import { callClaude, type Effort } from "@/lib/claude-cli";
import { DB_SCHEMA } from "@/lib/db-schema";
import type { PreparedFile } from "@/lib/file-parsers";
import { kgContext, skuTable, vendorDirectory } from "./context";
import {
  AnalystSqlSchema,
  AnalystSynthesisSchema,
  ClarifyDraftSchema,
  CopilotClarifySchema,
  CopilotGenerateSchema,
  CopilotReviseSchema,
  QualitySchema,
  ExtractionSchema,
  jsonSchemaOf,
  type AnalystSql,
  type AnalystSynthesis,
  type ClarifyDraft,
  type CopilotClarify,
  type CopilotGenerate,
  type CopilotRevise,
  type Quality,
  type Extraction,
} from "./schemas";

export interface AiResult<T> {
  ok: boolean;
  data?: T;
  error?: string;
  model: string;
  durationMs: number;
  at: string;
}

async function structured<S extends z.ZodType>(
  schema: S,
  opts: { prompt: string; systemPrompt: string; effort: Effort; readDirs?: string[] },
): Promise<AiResult<z.infer<S>>> {
  const at = new Date().toISOString();
  const res = await callClaude<unknown>({ ...opts, jsonSchema: jsonSchemaOf(schema) });
  if (!res.ok) return { ok: false, error: res.error, model: res.model, durationMs: res.durationMs, at };
  const parsed = schema.safeParse(res.data);
  if (!parsed.success) {
    return { ok: false, error: `Claude output failed validation: ${parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`, model: res.model, durationMs: res.durationMs, at };
  }
  return { ok: true, data: parsed.data, model: res.model, durationMs: res.durationMs, at };
}

/** Last day of the supply period (Q1 FY27). */
const SUPPLY_END = "2027-06-30";

/** Shared writing style: the reader is a busy buyer, not an analyst. */
const PLAIN = `Write in very plain, short English for a busy buyer. Everyday words only: say "last quarter" not "Q4 baseline", "our 55% limit per vendor" not "concentration cap", "stronger board (BF-22)" not "SPEC_DEVIATION", "price delivered to the plant" not "normalized landed cost". Use product names, never SKU codes. Never write rule IDs, document IDs, table names, column names or status codes in the sentences; IDs belong only in the citations field. Round money: "₹22.94 lakh" or "₹4.01 crore", never paise on totals (price per box keeps two decimals). Call capped_55_l1_qualified "our recommended split".`;

// ---------------------------------------------------------------- 1. Extraction
const EXTRACT_SYSTEM = `You are the extraction step of a procurement sourcing system. You read ONE vendor quotation and map every price to the buyer's SKU master.
Rules:
- Return exactly one line per buyer SKU (all 30). If the vendor did not quote a SKU, use raw_uom "missing", raw_value null, and say why in source_excerpt.
- Never convert units or currencies. Report the number and unit exactly as written (₹/100 pcs stays per_100_pcs; a bundle of 25 is per_bundle_25; USD per 1000 boxes is usd_per_1000; ₹/kg is per_kg).
- A per-kg rate stated by ply applies to every SKU of that ply unless the vendor carves items out.
- "Same as last year" / "no change" → raw_uom "same_as_q4", raw_value null.
- Where a printed value is struck out and a corrected value written, use the corrected value and put the struck-out value in alternative_readings.
- Be honest about uncertainty: confidence below 0.85 for smudged or ambiguous digits, unclear units, or uncertain SKU mapping; list every plausible alternative reading.
- Capture every footnote and every commercial term (freight, surcharges, setup/stereo fees, rebates and their thresholds, payment, validity, board/BF statements) verbatim.
- extracted_bf: the burst factor the vendor states for that line (from a column, footnote or sentence). null if never stated.`;

export async function runExtraction(vendorId: string, file: PreparedFile, vendorHint?: string): Promise<AiResult<Extraction>> {
  const v = VENDOR_BY_ID.get(vendorId);
  const who = v ? `${v.vendor_name} (${v.city}), received via ${v.channel_label}` : vendorHint ?? "Unknown vendor (live upload)";
  const doc =
    file.kind === "read"
      ? `Use the Read tool to open the vendor document at this exact path: ${file.absPath}`
      : `Vendor document "${file.fileName}" (converted to text):\n<<<DOCUMENT\n${file.text}\nDOCUMENT>>>`;
  return structured(ExtractionSchema, {
    systemPrompt: EXTRACT_SYSTEM,
    effort: "medium",
    readDirs: file.kind === "read" ? [file.dir] : undefined,
    prompt: `Vendor: ${who}\n\nBuyer SKU master:\n${skuTable()}\n\n${doc}`,
  });
}

// ---------------------------------------------------------------- 2. RFx co-pilot
const COPILOT_SYSTEM = `You are an RFx co-pilot for a procurement buyer at an Indian FMCG manufacturer. You ground every statement in the company's own documents, definitions and rules, citing their IDs. You are concise and practical. Never invent prices.\n${PLAIN}`;

const VENDOR_FACING = `Vendors read the scope, sections, terms and questionnaire. Never put in them: what we paid or spent before, our target or total value, the 55% limit, scoring cut-offs, approval steps, our damage records, or any vendor's name, prices or fees.`;

export async function runCopilotClarify(brief: string): Promise<AiResult<CopilotClarify>> {
  return structured(CopilotClarifySchema, {
    systemPrompt: COPILOT_SYSTEM,
    effort: "medium",
    prompt: `${kgContext()}\n\nVENDOR DIRECTORY:\n${vendorDirectory()}\n\nSKU MASTER:\n${skuTable()}\n\nThe buyer wrote: "${brief}"\n\nAsk the 4 decisions that matter most before issuing this RFx. Each must be grounded in a specific rule or document (put the IDs in citations) and offer 2-3 quick-reply options with the recommended default first. Strict lengths: understanding = one sentence, max 25 words; question = one sentence, max 18 words, asking one thing; why_it_matters = one sentence, max 20 words; each option = max 9 words.`,
  });
}

export async function runCopilotGenerate(brief: string, answers: { question: string; answer: string }[]): Promise<AiResult<CopilotGenerate>> {
  const res = await structured(CopilotGenerateSchema, {
    systemPrompt: `${COPILOT_SYSTEM}\n${VENDOR_FACING}`,
    effort: "medium",
    prompt: `${kgContext()}\n\nVENDOR DIRECTORY:\n${vendorDirectory()}\n\nSKU MASTER:\n${skuTable()}\n\nBuyer brief: "${brief}"\nClarifications:\n${answers.map((a) => `- ${a.question} → ${a.answer}`).join("\n")}\n\nDraft the packed RFx. Do NOT list the 30 SKU rows (the system merges them from the SKU master). Provide: scope, sections (delivery, specs, quality, submission format), commercial clauses (freight, stereo/die ownership, rebates, FX, credit), questionnaire focus, spec overrides as SKU-id lists, vendor invites with each vendor's preferred channel, and edge cases the buyer should pre-empt (unit mixes, partial coverage, footnote fees). Keep the title under 10 words, the scope to 2 short sentences, each section body to 2-3 short sentences, each clause and edge case to one sentence. Fill every citations field with the governing rule/doc IDs.`,
  });
  return res.data ? { ...res, data: vendorSafe(res.data) } : res;
}

/** The buyer keeps talking: apply one spoken change to the drafted RFx. */
export async function runCopilotRevise(input: {
  message: string;
  scope: string;
  clauses: string[];
  questionnaire: { q_id: string; question: string; must_pass: boolean }[];
  chat: string[];
}): Promise<AiResult<CopilotRevise>> {
  return structured(CopilotReviseSchema, {
    systemPrompt: `${COPILOT_SYSTEM}\n${VENDOR_FACING} If asked to add something like that, do not, and say why.\nYou edit an RFx that is already drafted. Change only what the buyer asks for. If a request breaks a company rule, do not make the change: say which rule in plain words in the reply. If it is only a question, answer it and change nothing. If it is unclear, ask one short question and change nothing.`,
    effort: "low",
    prompt: `${kgContext()}\n\nSKU MASTER:\n${skuTable()}\n\nCURRENT RFx\nScope: ${input.scope}\nTerms:\n${input.clauses.map((c) => `- ${c}`).join("\n")}\nQuestionnaire:\n${input.questionnaire.map((q) => `- ${q.q_id}: ${q.question}${q.must_pass ? " (must pass)" : ""}`).join("\n")}\n\nCONVERSATION SO FAR:\n${input.chat.slice(-6).join("\n")}\n\nThe buyer now says: "${input.message}"`,
  });
}

// ---------------------------------------------------------------- 2b. Questionnaire reply + attached documents
export async function runQuality(vendorId: string, files: PreparedFile[]): Promise<AiResult<Quality>> {
  const v = VENDOR_BY_ID.get(vendorId)!;
  const reads = files.filter((f) => f.kind === "read");
  const res = await structured(QualitySchema, {
    systemPrompt: `You check a vendor's questionnaire reply and attached documents for a careful procurement buyer. The vendor answered in their own words and order; map each statement to the buyer's questions.
- Decide each status strictly by that question's rule. Do not be harsher or kinder than the rule.
- If an attached document contradicts the vendor's own words, trust the document and say so.
- Ignore the footer saying a document is a synthetic demo sample. Raise a document concern only for an expiry problem or a contradiction.
${PLAIN}`,
    effort: "low",
    readDirs: reads.length ? [reads[0].dir] : undefined,
    prompt: `Vendor: ${v.vendor_name}, ${v.city}\n\nQuestions:\n${QUESTIONNAIRE.map((q) => `${q.q_id}: ${q.question}\n   Rule: ${QUESTION_RULES[q.q_id]}`).join("\n")}\n\n${files.map((f) => (f.kind === "read" ? `Use the Read tool to open this file: ${f.absPath}` : `File "${f.fileName}":\n<<<DOCUMENT\n${f.text}\nDOCUMENT>>>`)).join("\n\n")}\n\nRead only the files listed here.`,
  });
  if (!res.data) return res;
  // Dates are compared by rule, not by the AI: a certificate that is attached but runs out early is a question for the buyer.
  const expiring = res.data.documents.find((d) => /ink/i.test(d.file) && d.valid_until && d.valid_until < SUPPLY_END);
  const answers = res.data.answers.map((a) => (a.q_id === "Q2" && expiring ? { ...a, status: "unsure" as const } : a));
  return { ...res, data: { ...res.data, answers } };
}

// ---------------------------------------------------------------- 3. Vendor follow-up
export async function runClarifyDraft(input: {
  vendorId: string;
  flaggedLines: { sku_id: string; product: string; flags: string[]; raw: string; landed: number | null }[];
}): Promise<AiResult<ClarifyDraft>> {
  const v = VENDOR_BY_ID.get(input.vendorId);
  if (!v) return { ok: false, error: "Unknown vendor", model: "", durationMs: 0, at: new Date().toISOString() };
  const channel = v.preferred_channel === "whatsapp" ? "whatsapp" : v.preferred_channel === "voice_whatsapp" ? "call_script" : "email";
  return structured(ClarifyDraftSchema, {
    systemPrompt: "You draft vendor follow-ups for an Indian procurement buyer. Match the channel: WhatsApp = short, friendly, simple English or light Hinglish, numbered asks; email = formal, subject line, numbered asks; call_script = what the buyer should say and confirm, bullet points. Ask only what resolves the flagged lines. Never reveal other vendors' prices, what we paid before, our own worked-out price, or our internal limits and rules.",
    effort: "low",
    prompt: `Vendor: ${v.vendor_name}, ${v.city}. Channel: ${channel}.\nEvent: RFX-CA-2027-Q1-COR (Q1 FY27 corrugated cartons, Company A East Hub).\nFlagged lines:\n${input.flaggedLines.map((l) => `- ${l.sku_id} ${l.product}: quoted "${l.raw}", flags ${l.flags.join(", ")}${l.landed != null ? `, our normalized ₹${l.landed}/box` : ""}`).join("\n")}\n\nDraft the follow-up.`,
  });
}

// ---------------------------------------------------------------- 4. Analyst: question → SQL
export const ANALYST_GLOSSARY = `Business glossary (use these definitions):
- Landed cost per box = quote_lines.effective_landed_inr (ex-GST, includes freight & amortized stereo, before conditional rebates). Quarterly spend = quote_lines.quarterly_spend_inr.
- Qualified vendor = vendors.knockout_failed = 0 AND vendors.quality_score >= 75.
- Valid line = quote_lines.is_quoted = 1 AND status NOT IN ('SPEC_DEVIATION','DISQUALIFIED','MISSING_LINE').
- Open / unreviewed line = status IN ('PENDING_REVIEW','SPEC_DEVIATION','HISTORICAL_FALLBACK','MISSING_LINE'). flag_reason holds comma-separated flags.
- Q4 FY26 baseline = skus.q4_baseline_inr (₹/box), skus.est_qtr_spend_inr (₹/quarter); total 42380000.
- Spec-upgrade lines = skus.q4_spec_bf < skus.required_bf (BF-18 → BF-22, SKUs 016-020 and 024). Separate them from like-for-like comparisons.
- Award scenarios are pre-computed deterministically in award_scenarios / award_allocations (keys: q4_baseline, best_single_qualified, uncapped_l1_qualified, capped_55_l1_qualified, and capped_55_without_<vendor_id> for dropping one vendor, e.g. capped_55_without_VND-HOOGHLY). For "what if we drop / lose / reject vendor X" always read capped_55_without_X from these tables (totals, new winners, shares) and compare with capped_55_l1_qualified; never rebuild it. scenario_net_total already includes volume rebates; if you must build any other split yourself, subtract the rebate (vendor_terms.rebate_pct percent of that vendor's spend when it reaches rebate_threshold_inr). When listing the standard options, leave out the capped_55_without_ rows. Use them for split-award and 55% cap questions; vendor shares are in award_vendor_shares.
- One vendor's total for all 30 items = vendor_totals.all_30_items_total_inr. The buyer sees this exact figure on screen, so always use it (never your own sum of quote_lines) when stating or comparing vendor totals; also return skipped_items and weaker_board_items when they are above 0. For "looked cheapest at first / like for like" questions, return first_look_total_inr, items_quoted, all_30_items_total_inr, skipped_items, weaker_board_items and price_rank for EVERY vendor, one row each, with that vendor's freight and fees added (SUM((effective_landed_inr - base_inr_per_box) * quarterly_qty)); a vendor is still cheapest if its price_rank is 1, so say whether its lead shrank, held or was lost.
- Treasury FX = ₹86.40/USD. USD lines: raw_uom = 'usd_per_1000', raw_quoted_value is USD per 1000 boxes. ₹/kg lines: raw_uom = 'per_kg'.
- Questionnaire: vendor_questionnaire_responses holds the answer, score, status (met | partly | not_met | unsure) and evidence read from each vendor's own reply and certificates; vendor_documents lists the attached documents with valid_until and any concern.
- Q4 history: historical_events, historical_event_vendors (participation_status QUOTED | NO_RESPONSE | NOT_INVITED_NO_EMAIL), historical_quotes.
- Vendor commercial terms as read from documents: vendor_terms.
- What we paid last quarter (skus.q4_baseline_inr) is the price of whichever vendor won the item then. A vendor's OWN last-quarter price is in historical_quotes. raw_uom = 'same_as_q4' lines are already priced from the vendor's own last-quarter price, so a gap to skus.q4_baseline_inr there does not mean the vendor raised its price.
- Quotes from different vendors for the same item are alternatives, only one is bought: never add their spend together or return such a total. Money at stake must come from award_allocations.
- Price shocks: a dollar move changes only usd_per_1000 lines and a per-kilo/kraft move changes only per_kg lines, on base_inr_per_box (not freight or fees). Leave every other line unchanged. "Recommended split" = scenario capped_55_l1_qualified.
- The person writing the answer sees only your rows and must not count or add them. Return every count and total the answer needs as its own column (e.g. COUNT(*) OVER (), SUM(...) OVER ()), split by like-for-like vs spec-upgrade where relevant.
Join vendors for names (vendor_name, short_name) and skus for product_name. Round money to 2 decimals. Prefer readable column aliases.`;

export interface PriorTurn { question: string; sql: string; headline: string }
const conversation = (h: PriorTurn[]) => (h.length ? `CONVERSATION SO FAR (oldest first). The new question may refer back to it ("that", "those", "same but without Surya"); if so, build on the earlier query:\n${h.map((t) => `Q: ${t.question}\nSQL: ${t.sql}\nAnswer: ${t.headline}`).join("\n")}\n\n` : "");

export async function runAnalystSql(question: string, lastError?: { sql: string; error: string }, history: PriorTurn[] = []): Promise<AiResult<AnalystSql>> {
  return structured(AnalystSqlSchema, {
    systemPrompt: "You translate a procurement leader's question into ONE read-only SQLite query (SELECT or WITH only, no semicolons inside). The query is executed exactly as written against the schema given. Prefer the fewest rows that answer the question: one row per vendor or per option for split, cap, share and price-shock questions; one row per item only when the question asks which items. Include each vendor's share_pct for any split question. Return a chart mapping whenever the rows compare 2 to 20 vendors, options or items on one measure (one label column, 1-2 numeric columns of the same unit). The chart label column must be a product name or vendor name, never an ID, and the chart title plain English.",
    effort: "low",
    prompt: `SCHEMA:\n${DB_SCHEMA}\n\n${ANALYST_GLOSSARY}\n\n${conversation(history)}QUESTION: ${question}${lastError ? `\n\nYour previous query failed.\nSQL: ${lastError.sql}\nSQLite error: ${lastError.error}\nFix it.` : ""}`,
  });
}

// ---------------------------------------------------------------- 5. Analyst: rows → grounded answer
export async function runAnalystSynthesis(input: {
  question: string;
  sql: string;
  columns: string[];
  rows: (string | number | null)[][];
  overrideCount: number;
  history?: PriorTurn[];
}): Promise<AiResult<AnalystSynthesis>> {
  const rows = input.rows.slice(0, 150);
  const table = [input.columns.join(" | "), ...rows.map((r) => r.join(" | "))].join("\n");
  return structured(AnalystSynthesisSchema, {
    systemPrompt: `You explain query results to a VP Procurement. Use ONLY numbers that appear in the result rows (you may round them; do not compute new totals unless trivially summing 2-3 shown values, and say so). If a plan breaks one of our rules (such as the 55% limit), the headline must say so. Never count rows yourself: state a count only if a column gives it. Never state a cause the rows do not show, and never accuse a vendor of being untruthful. Explain what it means for the award decision and why. Put the governing company rule/doc IDs in citations. Mention open review items or overrides when relevant. Indian number formatting (₹ lakh/crore, 2 decimals at most) is welcome.\n${PLAIN}\nStrict lengths: headline = the direct answer in one sentence, max 18 words. answer = 2-3 short sentences, max 55 words. key_figures = the 3 or 4 that matter most, value = one number with its unit, label = max 4 words. why = max 2 sentences. caveats = max 3, one short sentence each.\n\n${kgContext()}`,
    effort: "medium",
    prompt: `${input.history?.length ? `EARLIER IN THIS CONVERSATION:\n${input.history.map((t) => `${t.question} → ${t.headline}`).join("\n")}\n\n` : ""}QUESTION: ${input.question}\nSQL EXECUTED:\n${input.sql}\nBUYER OVERRIDES SO FAR: ${input.overrideCount}\nRESULT (${input.rows.length} rows${input.rows.length > rows.length ? `, first ${rows.length} shown` : ""}):\n${table}`,
  });
}

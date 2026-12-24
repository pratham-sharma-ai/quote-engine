// Resolves citation IDs (rules, documents, definitions, questionnaire items) for the UI.
import { KG_DEFINITIONS, KG_DOCUMENTS, KG_RULES, QUESTIONNAIRE } from "@/data/company-seed";
import type { FlagCode, LineStatus } from "./types";

export interface Citation { id: string; kind: "Rule" | "Document" | "Definition" | "Question" | "Reference"; title: string; text: string }

export function resolveCitation(id: string): Citation {
  const r = KG_RULES.find((x) => x.rule_id === id);
  if (r) return { id, kind: "Rule", title: r.category, text: `${r.summary} Enforcement: ${r.enforcement}. Source: ${r.source_doc_ids}.` };
  const d = KG_DOCUMENTS.find((x) => x.doc_id === id);
  if (d) return { id, kind: "Document", title: d.title, text: d.excerpt };
  const f = KG_DEFINITIONS.find((x) => x.def_id === id);
  if (f) return { id, kind: "Definition", title: f.name, text: `${f.formula}. ${f.description}` };
  const q = QUESTIONNAIRE.find((x) => x.q_id === id);
  if (q) return { id, kind: "Question", title: `Questionnaire ${q.q_id}`, text: `${q.question} (weight ${q.weight}${q.is_knockout ? ", knockout" : ""})` };
  return { id, kind: "Reference", title: id, text: "Reference cited by the AI." };
}

export const FLAG_LABEL: Record<FlagCode, string> = {
  LOW_CONFIDENCE: "Hard to read",
  PRICE_OUTLIER_VS_Q4: "Moved over 15% since last quarter",
  PRICE_OUTLIER_VS_PEER_MEDIAN: "Over 10% away from other vendors",
  FX_CONVERSION: "Quoted in dollars",
  BUNDLE_CONVERSION: "Quoted per bundle of 25",
  HISTORICAL_FALLBACK: "Said “same as last year”",
  INFERRED_FREIGHT: "Freight was extra, so we added it",
  SPEC_DEVIATION: "Weaker board than we asked for",
  MISSING_LINE: "Not quoted",
};

export const STATUS_LABEL: Record<LineStatus, string> = {
  AUTO_VERIFIED: "Checked",
  PENDING_REVIEW: "Please check",
  SPEC_DEVIATION: "Weaker board",
  MISSING_LINE: "Not quoted",
  HISTORICAL_FALLBACK: "Please check",
  BUYER_APPROVED: "You approved it",
  BUYER_OVERRIDDEN: "You changed it",
  DISQUALIFIED: "Ruled out",
};

export type Tone = "good" | "warn" | "bad" | "muted" | "info";
export const STATUS_TONE: Record<LineStatus, Tone> = {
  AUTO_VERIFIED: "good",
  BUYER_APPROVED: "good",
  BUYER_OVERRIDDEN: "info",
  PENDING_REVIEW: "warn",
  HISTORICAL_FALLBACK: "warn",
  SPEC_DEVIATION: "bad",
  DISQUALIFIED: "bad",
  MISSING_LINE: "muted",
};

/** Root-cause groups for the approval queue, in priority order. */
export const ROOT_CAUSES: { flag: FlagCode; title: string; why: string; rule: string; batchSafe: boolean }[] = [
  { flag: "SPEC_DEVIATION", title: "Weaker board than we asked for", why: "Cheaper because the board is weaker. Waive only with a QA sign-off.", rule: "RULE-SPEC-01", batchSafe: false },
  { flag: "LOW_CONFIDENCE", title: "Hard to read", why: "Smudged or ambiguous digits. Check the source and pick the right reading.", rule: "RULE-TRUST-01", batchSafe: false },
  { flag: "PRICE_OUTLIER_VS_Q4", title: "Price moved more than 15% vs last quarter", why: "Either a real price move or a misread. Confirm before it can win a line.", rule: "RULE-TRUST-01", batchSafe: false },
  { flag: "PRICE_OUTLIER_VS_PEER_MEDIAN", title: "Price is far from the other vendors", why: "More than 10% away from what other vendors quoted for the same item.", rule: "RULE-TRUST-01", batchSafe: false },
  { flag: "MISSING_LINE", title: "Vendor did not quote these lines", why: "Ask the vendor, or award these lines elsewhere.", rule: "RULE-SPEC-02", batchSafe: false },
  { flag: "HISTORICAL_FALLBACK", title: "“Same as last year” — priced from last quarter", why: "Used the vendor's own last-quarter price. Confirm it still holds.", rule: "RULE-NORM-04", batchSafe: false },
  { flag: "FX_CONVERSION", title: "Quoted in dollars", why: "Converted at ₹86.40 to the dollar. Safe to approve together.", rule: "RULE-NORM-02", batchSafe: true },
  { flag: "BUNDLE_CONVERSION", title: "Quoted per bundle of 25", why: "Divided by 25 to get a box price. Safe to approve together.", rule: "RULE-NORM-02", batchSafe: true },
  { flag: "INFERRED_FREIGHT", title: "Freight was extra, so we added it", why: "Extra freight never counts as zero. We used our standard rate for the distance.", rule: "RULE-NORM-03", batchSafe: true },
];
export const BATCH_SAFE_FLAGS = new Set<FlagCode>(["FX_CONVERSION", "BUNDLE_CONVERSION", "INFERRED_FREIGHT"]);

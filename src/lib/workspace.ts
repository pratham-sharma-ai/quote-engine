// Pure workspace model: state shape, demo snapshot, derivation and buyer decisions.
// Shared by the browser UI, the /api/state route and the MCP server — one engine, many surfaces.
import { QUESTIONNAIRE, VENDORS } from "@/data/company-seed";
import type { AnalystSql, AnalystSynthesis, ClarifyDraft, CopilotClarify, CopilotGenerate, Extraction, Quality } from "./ai/schemas";
import { contextWithTerms, toRawLines, type QualityDecisions, type VendorTermsRecord } from "./extraction-map";
import { BATCH_SAFE_FLAGS } from "./kg";
import { buildQuoteLines, computeAwardScenarios, OPEN_STATUSES, queueSummary, vendorSummaries, type AwardScenario, type EngineContext, type VendorSummary } from "./normalize";
import { SNAPSHOT } from "./snapshot";
import type { AuditEntry, BuyerAction, BuyerApproval, NormalizedLine } from "./types";

export const STARTER_BRIEF =
  "I need 30 types of cartons for both Howrah plants, April to June 2027. Rusk boxes got crushed in the rains last year.";
export const BUYER = "Buyer (East Hub Procurement)";

export type Source = "live" | "snapshot";
export interface ExtractionRecord { extraction: Extraction; quality?: Quality; model: string; durationMs: number; at: string; source: Source }
export interface DraftRecord { draft: ClarifyDraft; source: Source; at: string }
export interface ReplyRecord { text: string; at: string; applied: boolean; changed: string[] }
export interface AnalystEntry {
  id: string;
  question: string;
  sql: string;
  approach: string;
  chart: AnalystSql["chart"];
  repaired: boolean;
  synthesis: AnalystSynthesis | null;
  synthesizedWithOverrides: number;
  source: Source;
  at: string;
  error?: string;
}
export interface CopilotState {
  brief: string;
  clarify?: CopilotClarify;
  answers: Record<string, string>;
  generate?: CopilotGenerate;
  /** The talk after the first draft, and the edits it made. */
  chat?: { from: "buyer" | "ai"; text: string }[];
  questionnaire?: { q_id: string; question: string; must_pass: boolean }[];
  lines?: Record<string, { qty?: number; removed?: boolean }>;
  source?: Source;
}
export interface Persisted {
  stage: number;
  copilot: CopilotState;
  extractions: Record<string, ExtractionRecord>;
  drafts: Record<string, DraftRecord>;
  replies: Record<string, ReplyRecord>;
  approvals: BuyerApproval[];
  audit: AuditEntry[];
  analyst: AnalystEntry[];
  qualityDecisions: QualityDecisions;
  award?: { at: string; by: string; total_inr: number };
}

export const DEFAULT_QUESTIONNAIRE = QUESTIONNAIRE.map((q) => ({ q_id: q.q_id, question: q.question, must_pass: q.is_knockout }));

export const EMPTY: Persisted = { stage: 1, copilot: { brief: STARTER_BRIEF, answers: {} }, extractions: {}, drafts: {}, replies: {}, approvals: [], audit: [], analyst: [], qualityDecisions: {} };

export const uid = () => Math.random().toString(36).slice(2, 10);
export const now = () => new Date().toISOString();
export const makeAudit = (entity_type: string, entity_id: string, action: string, details: unknown, actor = BUYER): AuditEntry => ({
  event_id: `AUD-${uid()}`, timestamp: now(), actor, entity_type, entity_id, action, details_json: JSON.stringify(details),
});

export function snapshotState(): Persisted {
  const s = SNAPSHOT;
  return {
    stage: 1,
    copilot: {
      brief: s.copilot.brief,
      clarify: s.copilot.clarify,
      answers: Object.fromEntries(s.copilot.clarify.questions.map((q, i) => [q.id, s.copilot.answers[i]?.answer ?? q.options[0]])),
      generate: s.copilot.generate,
      source: "snapshot",
    },
    extractions: Object.fromEntries(Object.entries(s.extractions).map(([id, e]) => [id, { extraction: e.extraction, quality: e.quality, model: e.model, durationMs: e.durationMs, at: e.extracted_at, source: "snapshot" as const }])),
    drafts: Object.fromEntries(Object.entries(s.clarify_drafts).filter(([, d]) => d).map(([id, d]) => [id, { draft: d!, source: "snapshot" as const, at: s.captured_at }])),
    replies: {},
    approvals: [],
    audit: [makeAudit("event", "RFX-CA-2027-Q1-COR", "SNAPSHOT_LOADED", { captured_at: s.captured_at, model: s.model_used }, "System")],
    analyst: [], // the buyer asks; saved answers are only a fallback
    qualityDecisions: {},
  };
}

export interface Derived {
  quality: Record<string, Quality | undefined>;
  /** Quality answers the AI could not settle and the buyer has not decided. */
  qualityOpen: { vendor_id: string; q_id: string }[];
  terms: Record<string, VendorTermsRecord>;
  ctx: EngineContext;
  extractedVendorIds: string[];
  lines: NormalizedLine[];
  summaries: VendorSummary[];
  scenarios: AwardScenario[];
  queue: ReturnType<typeof queueSummary>;
  overrideCount: number;
}

/** Everything the buyer sees is recomputed from raw AI reads + buyer decisions. */
export function deriveWorkspace(extractions: Persisted["extractions"], approvals: BuyerApproval[], decisions: QualityDecisions = {}): Derived {
  const ids = VENDORS.map((v) => v.vendor_id).filter((id) => extractions[id]);
  const terms: Record<string, VendorTermsRecord> = Object.fromEntries(ids.map((id) => [id, { terms: extractions[id].extraction.terms, footnotes: extractions[id].extraction.footnotes }]));
  const quality = Object.fromEntries(ids.map((id) => [id, extractions[id].quality]));
  const full = contextWithTerms(terms, quality, decisions);
  const ctx: EngineContext = { ...full, vendors: new Map([...full.vendors].filter(([id]) => ids.includes(id))) };
  const raw = ids.flatMap((id) => toRawLines(id, extractions[id].extraction));
  const lines = buildQuoteLines(raw, approvals, ctx);
  return {
    quality,
    qualityOpen: ids.flatMap((id) => (quality[id]?.answers ?? []).filter((a) => a.status === "unsure" && !decisions[`${id}:${a.q_id}`]).map((a) => ({ vendor_id: id, q_id: a.q_id }))),
    terms, ctx, extractedVendorIds: ids, lines,
    summaries: ids.length ? vendorSummaries(lines, ctx).sort((a, b) => a.rank - b.rank) : [],
    scenarios: ids.length ? computeAwardScenarios(lines, ctx) : [],
    queue: queueSummary(lines),
    overrideCount: approvals.length,
  };
}

/** Appends buyer decisions + audit rows. Pure: returns the new state. */
export function applyDecision(s: Persisted, targets: { sku_id: string; vendor_id: string }[], action: BuyerAction, reason: string, new_value?: number, actor = BUYER): Persisted {
  const created = now();
  const approvals: BuyerApproval[] = targets.map((t) => ({ approval_id: `APR-${uid()}`, sku_id: t.sku_id, vendor_id: t.vendor_id, action, new_value, reason, actor, created_at: created }));
  const entries = approvals.map((a) => makeAudit("quote_line", `${a.vendor_id}/${a.sku_id}`, action, { reason, new_value }, actor));
  return { ...s, approvals: [...s.approvals, ...approvals], audit: [...entries.reverse(), ...s.audit] };
}

/**
 * The trust gate for buyer decisions, whatever surface they come from.
 * Returns a reason string if the decision must be refused.
 */
export function checkDecision(line: NormalizedLine | undefined, action: BuyerAction, opts: { batch: boolean; new_value?: number }): string | null {
  if (!line) return "No such line in this event.";
  if (action === "APPROVE") {
    if (!OPEN_STATUSES.includes(line.status) && line.status !== "PENDING_REVIEW") return `Already ${line.status}.`;
    if (line.status === "SPEC_DEVIATION") return "Below the required board grade — use WAIVE_SPEC with a QA reason, or DISQUALIFY.";
    if (line.status === "MISSING_LINE") return "Vendor did not quote this line; nothing to approve.";
    if (opts.batch && !line.flags.every((f) => BATCH_SAFE_FLAGS.has(f))) return `Needs individual review (${line.flags.join(", ")}).`;
  }
  if ((action === "OVERRIDE_RATE" || action === "UPDATE_FREIGHT") && (opts.new_value == null || !(opts.new_value >= 0))) return "new_value (₹/box) is required.";
  if (action === "WAIVE_SPEC" && line.status !== "SPEC_DEVIATION") return "Only spec deviations can be waived.";
  return null;
}

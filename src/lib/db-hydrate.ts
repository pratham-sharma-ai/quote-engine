// Isomorphic: builds the analyst SQLite DB from workspace state (browser and Node tests).
import type { Database, SqlJsStatic } from "sql.js";
import {
  HISTORICAL_EVENTS,
  HISTORICAL_EVENT_VENDORS,
  HISTORICAL_QUOTES,
  KG_DEFINITIONS,
  KG_DOCUMENTS,
  KG_RULES,
  QUESTIONNAIRE,
  SKUS,
} from "@/data/company-seed";
import { DB_SCHEMA } from "./db-schema";
import { guardReadOnlySql } from "./sql-guard";
import { computeAwardScenarios, vendorSummaries, isQualifiedVendor } from "./normalize";
import type { Quality } from "./ai/schemas";
import { contextWithTerms, qualityPoints, type QualityDecisions, type VendorTermsRecord } from "./extraction-map";
import type { AuditEntry, BuyerApproval, NormalizedLine } from "./types";

export interface WorkspaceSnapshot {
  lines: NormalizedLine[];
  approvals: BuyerApproval[];
  audit: AuditEntry[];
  terms?: Record<string, VendorTermsRecord | undefined>;
  quality?: Record<string, Quality | undefined>;
  qualityDecisions?: QualityDecisions;
}

type Val = string | number | null;
const b = (x: boolean) => (x ? 1 : 0);

function insertAll(db: Database, table: string, rows: Record<string, Val>[]) {
  if (!rows.length) return;
  const cols = Object.keys(rows[0]);
  const stmt = db.prepare(`INSERT INTO ${table} (${cols.join(",")}) VALUES (${cols.map(() => "?").join(",")})`);
  for (const r of rows) stmt.run(cols.map((c) => r[c] ?? null));
  stmt.free();
}

export function buildDatabase(SQL: SqlJsStatic, state: WorkspaceSnapshot): Database {
  const ctx = contextWithTerms(state.terms ?? {}, state.quality, state.qualityDecisions);
  const db = new SQL.Database();
  const firstLook = (vendorId: string) => {
    const quoted = state.lines.filter((l) => l.vendor_id === vendorId && l.is_quoted && l.base_inr_per_box != null);
    const total = quoted.reduce((sum, l) => sum + l.base_inr_per_box! * ctx.skus.get(l.sku_id)!.quarterly_qty, 0);
    return { first_look_total_inr: Math.round(total * 100) / 100, items_quoted: quoted.length, skipped_items: state.lines.filter((l) => l.vendor_id === vendorId && !l.is_quoted).length, weaker_board_items: quoted.filter((l) => l.status === "SPEC_DEVIATION").length };
  };
  db.run(DB_SCHEMA);
  db.run("BEGIN");
  insertAll(db, "kg_documents", KG_DOCUMENTS.map((d) => ({ ...d })));
  insertAll(db, "kg_definitions", KG_DEFINITIONS.map((d) => ({ ...d })));
  insertAll(db, "kg_rules", KG_RULES.map((r) => ({ ...r })));
  insertAll(db, "skus", SKUS.map((s) => ({ ...s })));
  insertAll(db, "vendors", [...ctx.vendors.values()].map((v) => {
    const row: Record<string, Val> = { ...v, knockout_failed: b(v.knockout_failed) };
    delete row.channel_label;
    return row;
  }));
  insertAll(db, "vendor_totals", vendorSummaries(state.lines, ctx).map((s) => ({ vendor_id: s.vendor_id, all_30_items_total_inr: s.full_basket_total_inr, ...firstLook(s.vendor_id), price_rank: s.rank })));
  insertAll(db, "questionnaire_items", QUESTIONNAIRE.map((q) => ({ ...q, is_knockout: b(q.is_knockout) })));
  insertAll(db, "vendor_questionnaire_responses", Object.entries(state.quality ?? {}).flatMap(([vendor_id, q]) => (q?.answers ?? []).map((a) => {
    const d = state.qualityDecisions?.[`${vendor_id}:${a.q_id}`];
    return { vendor_id, q_id: a.q_id, answer: a.answer, score: qualityPoints(a.status, QUESTIONNAIRE.find((x) => x.q_id === a.q_id)!.weight, d), passed_knockout: b(d !== "reject" && (d === "accept" || a.status !== "not_met")), status: d === "accept" ? "met" : d === "reject" ? "not_met" : a.status, evidence_note: a.reason, source_file: a.source_file };
  })));
  insertAll(db, "vendor_documents", Object.entries(state.quality ?? {}).flatMap(([vendor_id, q]) => (q?.documents ?? []).map((d) => ({ vendor_id, file: d.file, what_it_is: d.what_it_is, valid_until: d.valid_until, concern: d.concern }))));
  insertAll(db, "historical_events", HISTORICAL_EVENTS.map((e) => ({ ...e })));
  insertAll(db, "historical_event_vendors", HISTORICAL_EVENT_VENDORS.map((e) => ({ ...e })));
  insertAll(db, "historical_quotes", HISTORICAL_QUOTES.map((q) => ({ ...q, won_line: b(q.won_line) })));
  insertAll(db, "quote_lines", state.lines.map((l) => ({
    sku_id: l.sku_id, vendor_id: l.vendor_id, is_quoted: b(l.is_quoted),
    raw_quoted_value: l.raw_quoted_value, raw_uom: l.raw_uom, raw_currency: l.raw_currency,
    extracted_bf: l.extracted_bf, extracted_ply: l.extracted_ply, base_inr_per_box: l.base_inr_per_box,
    stereo_amortized_inr: l.stereo_amortized_inr, freight_inr_per_box: l.freight_inr_per_box,
    effective_landed_inr: l.effective_landed_inr, quarterly_spend_inr: l.quarterly_spend_inr,
    vs_q4_delta_inr: l.vs_q4_delta_inr, vs_q4_delta_pct: l.vs_q4_delta_pct, peer_median_inr: l.peer_median_inr,
    is_spec_upgrade: b(l.is_spec_upgrade), confidence: l.confidence,
    alternative_readings: l.alternative_readings ? JSON.stringify(l.alternative_readings) : null,
    status: l.status, flag_reason: l.flags.join(","), source_file: l.source_file,
    source_location: l.source_location, source_excerpt: l.source_excerpt,
    normalization_formula: l.normalization_formula, kg_rules_applied: l.kg_rules_applied.join(","),
  })));
  insertAll(db, "buyer_approvals", state.approvals.map((a) => ({ ...a, new_value: a.new_value ?? null })));
  insertAll(db, "audit_log", state.audit.map((a) => ({ ...a })));
  const terms = state.terms ?? {};
  insertAll(db, "vendor_terms", Object.entries(terms).filter(([, t]) => t).map(([vendor_id, rec]) => {
    const t = rec!.terms;
    return {
      vendor_id, freight_basis: t.freight_basis, freight_note: t.freight_note,
      plant2_surcharge_inr_per_box: t.plant2_surcharge_inr_per_box, stereo_fee_per_sku_inr: t.stereo_fee_per_sku_inr,
      rebate_pct: t.rebate_pct, rebate_threshold_inr: t.rebate_threshold_inr, payment_days: t.payment_days,
      prompt_discount_pct: t.prompt_discount_pct, validity: t.validity,
      spec_notes: JSON.stringify(t.spec_notes), footnotes: JSON.stringify(rec!.footnotes),
    };
  }));
  // "What if we drop vendor X?" uses the same engine as the recommendation, so the chat and the screen can never disagree.
  const without = [...ctx.vendors.values()].filter(isQualifiedVendor).flatMap((v) => {
    const vendors = new Map(ctx.vendors).set(v.vendor_id, { ...v, knockout_failed: true });
    if (![...vendors.values()].some(isQualifiedVendor)) return [];
    return computeAwardScenarios(state.lines, { ...ctx, vendors })
      .filter((s) => s.key === "capped_55_l1_qualified")
      .map((s) => ({ ...s, key: `capped_55_without_${v.vendor_id}`, label: `Recommended method without ${v.short_name}` }));
  });
  const scenarios = [...computeAwardScenarios(state.lines, ctx), ...without];
  insertAll(db, "award_scenarios", scenarios.map((s) => ({
    scenario_key: s.key, label: s.label, gross_total_inr: s.gross_total_inr, rebate_inr: s.rebate_inr, net_total_inr: s.net_total_inr,
    savings_vs_q4_inr: s.savings_vs_q4_inr, savings_vs_q4_pct: s.savings_vs_q4_pct, unreviewed_lines: s.unreviewed_lines, notes: s.notes.join(" | "),
  })));
  insertAll(db, "award_allocations", scenarios.flatMap((s) => s.allocations.map((a) => ({
    scenario_key: s.key, sku_id: a.sku_id, vendor_id: a.vendor_id, landed_inr: a.landed_inr, spend_inr: a.spend_inr, line_status: a.status,
  }))));
  insertAll(db, "award_vendor_shares", scenarios.flatMap((s) => Object.entries(s.vendor_shares).map(([vendor_id, share]) => ({
    scenario_key: s.key, vendor_id,
    spend_inr: Math.round(s.allocations.filter((a) => a.vendor_id === vendor_id).reduce((x, a) => x + a.spend_inr, 0) * 100) / 100,
    share_pct: Math.round(share * 10000) / 100,
  }))));
  db.run("COMMIT");
  return db;
}

export interface QueryResult { columns: string[]; rows: Val[][]; ms: number }

/** Guarded read-only execution. Throws with the SQLite message on error (for 1-shot repair). */
export function runReadOnly(db: Database, sql: string): QueryResult {
  const g = guardReadOnlySql(sql);
  if (!g.ok) throw new Error(`Blocked by read-only guard: ${g.reason}`);
  const t0 = performance.now();
  const res = db.exec(g.sql);
  const ms = Math.round((performance.now() - t0) * 100) / 100;
  if (!res.length) return { columns: [], rows: [], ms };
  return { columns: res[0].columns, rows: res[0].values as Val[][], ms };
}

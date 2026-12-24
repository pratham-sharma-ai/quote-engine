// Isomorphic: turns a validated Claude extraction into engine inputs.
import { QUESTIONNAIRE, SKUS, STATUS_POINTS, VENDORS } from "@/data/company-seed";
import { defaultContext, type EngineContext } from "./normalize";
import type { Extraction, ExtractedTerms, Quality } from "./ai/schemas";
import type { FreightTerms, RawQuoteLine, Vendor } from "./types";

/** Exactly one RawQuoteLine per SKU; anything Claude did not return becomes a missing line. */
export function toRawLines(vendorId: string, ex: Extraction): RawQuoteLine[] {
  const bySku = new Map(ex.lines.map((l) => [l.sku_id, l]));
  return SKUS.map((s) => {
    const l = bySku.get(s.sku_id);
    if (!l)
      return {
        sku_id: s.sku_id, vendor_id: vendorId, raw_quoted_value: null, raw_uom: "missing", raw_currency: "INR",
        extracted_bf: null, extracted_ply: null, confidence: 1, source_location: "—", source_excerpt: "Not present in vendor document",
      };
    const missing = l.raw_uom === "missing" || (l.raw_value == null && l.raw_uom !== "same_as_q4");
    return {
      sku_id: s.sku_id,
      vendor_id: vendorId,
      raw_quoted_value: missing ? null : l.raw_value,
      raw_uom: missing ? "missing" : l.raw_uom,
      raw_currency: l.raw_currency,
      extracted_bf: l.extracted_bf,
      extracted_ply: l.extracted_ply,
      confidence: Math.max(0, Math.min(1, l.confidence)),
      alternative_readings: l.alternative_readings.length ? l.alternative_readings : undefined,
      source_location: l.source_location,
      source_excerpt: l.source_excerpt || l.document_label,
    };
  });
}

/** Commercial terms read from the document override the vendor master for the math. */
export function applyExtractedTerms(v: Vendor, t: ExtractedTerms | undefined): Vendor {
  if (!t) return v;
  // RULE-NORM-03: unclear freight is never assumed free.
  const freight: FreightTerms =
    t.freight_basis === "delivered" ? "delivered" : t.freight_basis === "extra_beyond_distance" ? "extra_beyond_40km" : "ex_works";
  return {
    ...v,
    freight_terms: freight,
    plant2_surcharge_inr: t.plant2_surcharge_inr_per_box ?? 0,
    stereo_fee_per_sku_inr: t.stereo_fee_per_sku_inr ?? 0,
    rebate_pct: t.rebate_pct != null ? t.rebate_pct / 100 : 0,
    rebate_threshold_inr: t.rebate_threshold_inr ?? 0,
    payment_days: t.payment_days ?? v.payment_days,
  };
}

export interface VendorTermsRecord {
  terms: ExtractedTerms;
  footnotes: { text: string; location: string }[];
}

/** Buyer's own call on an answer the AI was unsure about. Key: `${vendor_id}:${q_id}`. */
export type QualityDecisions = Record<string, "accept" | "reject">;

/** Fixed points for one answer. The AI reads evidence and picks a status; this rule turns it into a score. */
export function qualityPoints(status: keyof typeof STATUS_POINTS, weight: number, decision?: "accept" | "reject") {
  return weight * (decision === "accept" ? 1 : decision === "reject" ? 0 : STATUS_POINTS[status]);
}

/** Quality gate from what the vendor actually sent: score out of 100, and whether any must-pass question failed. */
export function applyQuality(v: Vendor, q: Quality | undefined, decisions: QualityDecisions = {}): Vendor {
  if (!q) return { ...v, quality_score: 0, knockout_failed: true, qualification_status: "FAIL" };
  let score = 0, failed = false;
  for (const item of QUESTIONNAIRE) {
    const a = q.answers.find((x) => x.q_id === item.q_id);
    const d = decisions[`${v.vendor_id}:${item.q_id}`];
    if (a) score += qualityPoints(a.status, item.weight, d);
    if (item.is_knockout && (!a || d === "reject" || (a.status === "not_met" && d !== "accept"))) failed = true;
  }
  score = Math.round(score);
  return { ...v, quality_score: score, knockout_failed: failed, qualification_status: failed || score < 75 ? "FAIL" : "PASS" };
}

/** Engine context where each vendor's math uses the terms read from its own document. */
export function contextWithTerms(terms: Record<string, VendorTermsRecord | undefined>, quality?: Record<string, Quality | undefined>, decisions?: QualityDecisions): EngineContext {
  return defaultContext({
    vendors: new Map(VENDORS.map((v) => {
      const withTerms = applyExtractedTerms(v, terms[v.vendor_id]?.terms);
      return [v.vendor_id, quality ? applyQuality(withTerms, quality[v.vendor_id], decisions) : withTerms] as const;
    })),
  });
}

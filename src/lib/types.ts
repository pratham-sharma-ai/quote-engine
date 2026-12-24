// Shared domain types for the Company A corrugated RFx workspace.

export type Plant = "Plant 1 (Howrah)" | "Plant 2 (Howrah)";

export interface Sku {
  sku_id: string;
  product_name: string;
  category: string;
  box_type: string;
  dimensions_mm: string;
  ply: number;
  gsm_spec: string;
  required_bf: number;
  q4_spec_bf: number; // 18 for the six upgraded fragile SKUs, else = required_bf
  weight_kg: number;
  quarterly_qty: number;
  plant: Plant;
  q4_baseline_inr: number;
  est_qtr_spend_inr: number;
  special_rule_id: string | null;
}

export type Channel = "email" | "whatsapp" | "voice_whatsapp";

/** How a vendor's price relates to delivery at the plant gate. */
export type FreightTerms =
  | "delivered" // gate-delivered, freight included
  | "extra_beyond_40km" // "freight extra beyond 40 km from our godown"
  | "ex_works"; // ex-godown: buyer arranges transport

export type Q4Participation = "QUOTED" | "NO_RESPONSE" | "NOT_INVITED_NO_EMAIL";

export interface Vendor {
  vendor_id: string;
  vendor_name: string;
  short_name: string;
  city: string;
  preferred_channel: Channel;
  channel_label: string;
  distance_km: number;
  payment_days: number;
  quality_score: number;
  knockout_failed: boolean;
  qualification_status: "PASS" | "CONDITIONAL" | "FAIL";
  rebate_threshold_inr: number;
  rebate_pct: number;
  stereo_fee_per_sku_inr: number;
  plant2_surcharge_inr: number;
  freight_terms: FreightTerms;
  sample_file: string;
  q4_participation: Q4Participation;
}

export type RawUom =
  | "per_box"
  | "per_100_pcs"
  | "per_bundle_25"
  | "per_kg"
  | "usd_per_1000"
  | "same_as_q4"
  | "missing";

/** One line exactly as read from the vendor's file (by Claude or ground truth). */
export interface RawQuoteLine {
  sku_id: string;
  vendor_id: string;
  raw_quoted_value: number | null;
  raw_uom: RawUom;
  raw_currency: "INR" | "USD";
  extracted_bf: number | null;
  extracted_ply: number | null;
  confidence: number; // 0..1
  alternative_readings?: number[];
  source_location: string;
  source_excerpt: string;
}

export type LineStatus =
  | "AUTO_VERIFIED"
  | "PENDING_REVIEW"
  | "SPEC_DEVIATION"
  | "MISSING_LINE"
  | "HISTORICAL_FALLBACK"
  | "BUYER_APPROVED"
  | "BUYER_OVERRIDDEN"
  | "DISQUALIFIED";

export type FlagCode =
  | "LOW_CONFIDENCE"
  | "PRICE_OUTLIER_VS_Q4"
  | "PRICE_OUTLIER_VS_PEER_MEDIAN"
  | "FX_CONVERSION"
  | "BUNDLE_CONVERSION"
  | "HISTORICAL_FALLBACK"
  | "INFERRED_FREIGHT"
  | "SPEC_DEVIATION"
  | "MISSING_LINE";

export interface NormalizedLine extends RawQuoteLine {
  is_quoted: boolean;
  source_file: string;
  base_inr_per_box: number | null;
  stereo_amortized_inr: number;
  freight_inr_per_box: number; // distance freight + plant surcharge
  effective_landed_inr: number | null; // ex-GST, pre conditional rebate
  quarterly_spend_inr: number | null;
  vs_q4_delta_inr: number | null;
  vs_q4_delta_pct: number | null;
  peer_median_inr: number | null;
  is_spec_upgrade: boolean;
  status: LineStatus;
  flags: FlagCode[];
  normalization_formula: string;
  kg_rules_applied: string[];
  spec_waived: boolean;
}

export type BuyerAction = "APPROVE" | "OVERRIDE_RATE" | "UPDATE_FREIGHT" | "WAIVE_SPEC" | "DISQUALIFY";

export interface BuyerApproval {
  approval_id: string;
  sku_id: string;
  vendor_id: string;
  action: BuyerAction;
  new_value?: number; // landed ₹/box for OVERRIDE_RATE, freight ₹/box for UPDATE_FREIGHT
  reason: string;
  actor: string;
  created_at: string;
}

export interface AuditEntry {
  event_id: string;
  timestamp: string;
  actor: string;
  entity_type: string;
  entity_id: string;
  action: string;
  details_json: string;
}

export interface QuestionnaireItem {
  q_id: string;
  question: string;
  weight: number;
  is_knockout: boolean;
  kg_rule_ref: string;
}

export interface QuestionnaireResponse {
  vendor_id: string;
  q_id: string;
  answer: string;
  score: number;
  passed_knockout: boolean;
  evidence_note: string;
}

export interface KgDocument {
  doc_id: string;
  title: string;
  doc_type: string;
  version: string;
  summary: string;
  excerpt: string;
}

export interface KgDefinition {
  def_id: string;
  name: string;
  formula: string;
  description: string;
  source_doc_id: string | null;
}

export interface KgRule {
  rule_id: string;
  category: string;
  summary: string;
  enforcement: string;
  source_doc_ids: string;
  threshold_json: string | null;
}

export interface HistoricalEvent {
  event_id: string;
  event_name: string;
  quarter: string;
  channels_used: string;
  invited_count: number;
  quoted_count: number;
  total_awarded_inr: number;
}

export interface HistoricalEventVendor {
  event_id: string;
  vendor_id: string;
  participation_status: Q4Participation;
  channel_attempted: string;
  lines_quoted: number;
  lines_won: number;
}

export interface HistoricalQuote {
  event_id: string;
  sku_id: string;
  vendor_id: string;
  landed_inr: number;
  won_line: boolean;
}

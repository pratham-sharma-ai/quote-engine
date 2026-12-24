// Deterministic normalization engine. No LLM arithmetic anywhere in here.
// Every ₹ figure the buyer sees is computed by these pure functions.
import {
  CONCENTRATION_CAP,
  FREIGHT_BANDS,
  HISTORICAL_QUOTES,
  Q4_EVENT_ID,
  SKUS,
  TREASURY_FX_INR_PER_USD,
  VENDORS,
} from "@/data/company-seed";
import type {
  BuyerApproval,
  FlagCode,
  HistoricalQuote,
  LineStatus,
  NormalizedLine,
  RawQuoteLine,
  Sku,
  Vendor,
} from "./types";

export const MIN_CONFIDENCE = 0.85;
export const Q4_BAND = 0.15;
export const PEER_BAND = 0.1;

export const round2 = (n: number) => Math.round(n * 100) / 100;
const inr = (n: number) => `₹${n.toFixed(2)}`;

export interface EngineContext {
  skus: Map<string, Sku>;
  vendors: Map<string, Vendor>;
  history: HistoricalQuote[];
  fxInrPerUsd: number;
}

export function defaultContext(overrides: Partial<EngineContext> = {}): EngineContext {
  return {
    skus: new Map(SKUS.map((s) => [s.sku_id, s])),
    vendors: new Map(VENDORS.map((v) => [v.vendor_id, v])),
    history: HISTORICAL_QUOTES,
    fxInrPerUsd: TREASURY_FX_INR_PER_USD,
    ...overrides,
  };
}

export const isQualifiedVendor = (v: Vendor) => !v.knockout_failed && v.quality_score >= 75;

// ---------------------------------------------------------------------------
// 1. Per-line conversion: raw → ₹/box landed (before flags)
// ---------------------------------------------------------------------------
function convert(raw: RawQuoteLine, ctx: EngineContext): NormalizedLine {
  const sku = ctx.skus.get(raw.sku_id);
  const vendor = ctx.vendors.get(raw.vendor_id);
  if (!sku || !vendor) throw new Error(`Unknown SKU/vendor ${raw.sku_id}/${raw.vendor_id}`);

  const rules = new Set<string>();
  const steps: string[] = [];
  let base: number | null = null;
  const v = raw.raw_quoted_value;

  switch (raw.raw_uom) {
    case "per_box":
      base = v;
      if (v != null) steps.push(`${inr(v)}/box as quoted`);
      break;
    case "per_100_pcs":
      if (v != null) { base = v / 100; steps.push(`${inr(v)} per 100 pcs ÷ 100 = ${inr(base)}/box`); }
      rules.add("RULE-NORM-02");
      break;
    case "per_bundle_25":
      if (v != null) { base = v / 25; steps.push(`${inr(v)} per bundle of 25 ÷ 25 = ${inr(base)}/box`); }
      rules.add("RULE-NORM-02");
      break;
    case "per_kg":
      if (v != null) { base = v * sku.weight_kg; steps.push(`${inr(v)}/kg × ${sku.weight_kg} kg (DEF-BOX-WEIGHT) = ${inr(base)}/box`); }
      rules.add("RULE-NORM-01");
      break;
    case "usd_per_1000":
      if (v != null) { base = (v / 1000) * ctx.fxInrPerUsd; steps.push(`USD ${v} per 1,000 ÷ 1,000 × ₹${ctx.fxInrPerUsd}/USD = ${inr(base)}/box`); }
      rules.add("RULE-NORM-02");
      break;
    case "same_as_q4": {
      const own = ctx.history.find((h) => h.event_id === Q4_EVENT_ID && h.vendor_id === vendor.vendor_id && h.sku_id === sku.sku_id);
      base = own ? own.landed_inr : sku.q4_baseline_inr;
      steps.push(own
        ? `"Same as last year" → vendor's own Q4 FY26 quote ${inr(base)}/box (${Q4_EVENT_ID})`
        : `"Same as last year" → DOC-PO-Q4FY26 rate ${inr(base)}/box`);
      rules.add("RULE-NORM-04");
      break;
    }
    case "missing":
      base = null;
      break;
  }

  const quoted = raw.raw_uom !== "missing" && base != null;
  let stereo = 0;
  let freight = 0;
  if (quoted) {
    if (vendor.stereo_fee_per_sku_inr > 0) {
      stereo = vendor.stereo_fee_per_sku_inr / sku.quarterly_qty;
      steps.push(`+ stereo ₹${vendor.stereo_fee_per_sku_inr} ÷ ${sku.quarterly_qty.toLocaleString("en-IN")} boxes = ${inr(stereo)}`);
      rules.add("RULE-NORM-05");
    }
    // "same as last year" inherits last year's landed terms: no extra freight added.
    if (raw.raw_uom !== "same_as_q4") {
      if (vendor.freight_terms === "extra_beyond_40km" && vendor.distance_km > 40) {
        freight += FREIGHT_BANDS.beyond40km;
        steps.push(`+ inferred freight ${inr(FREIGHT_BANDS.beyond40km)} (godown ${vendor.distance_km} km > 40 km)`);
        rules.add("RULE-NORM-03");
      } else if (vendor.freight_terms === "ex_works") {
        const f = vendor.distance_km > 40 ? FREIGHT_BANDS.beyond40km : FREIGHT_BANDS.upTo40km;
        freight += f;
        steps.push(`+ inferred freight ${inr(f)} (ex-godown, ${vendor.distance_km} km)`);
        rules.add("RULE-NORM-03");
      }
    }
    if (vendor.plant2_surcharge_inr > 0 && sku.plant === "Plant 2 (Howrah)") {
      freight += vendor.plant2_surcharge_inr;
      steps.push(`+ Plant 2 surcharge ${inr(vendor.plant2_surcharge_inr)} (vendor footnote)`);
      rules.add("RULE-NORM-03");
    }
  }

  const landed = quoted ? round2(base! + stereo + freight) : null;
  if (landed != null) steps.push(`= ${inr(landed)}/box landed, ex-GST`);
  const isUpgrade = sku.q4_spec_bf < sku.required_bf;

  return {
    ...raw,
    is_quoted: quoted,
    source_file: vendor.sample_file,
    base_inr_per_box: base == null ? null : round2(base),
    stereo_amortized_inr: Math.round(stereo * 10000) / 10000,
    freight_inr_per_box: round2(freight),
    effective_landed_inr: landed,
    quarterly_spend_inr: landed == null ? null : round2(landed * sku.quarterly_qty),
    vs_q4_delta_inr: landed == null ? null : round2(landed - sku.q4_baseline_inr),
    vs_q4_delta_pct: landed == null ? null : round2(((landed - sku.q4_baseline_inr) / sku.q4_baseline_inr) * 100),
    peer_median_inr: null,
    is_spec_upgrade: isUpgrade,
    status: "AUTO_VERIFIED",
    flags: [],
    normalization_formula: steps.join(" "),
    kg_rules_applied: [...rules],
    spec_waived: false,
  };
}

/** Recompute landed and derived fields after a buyer changes the rate or freight. */
function recompute(l: NormalizedLine, sku: Sku, landed: number, note: string): NormalizedLine {
  const v = round2(landed);
  return {
    ...l,
    effective_landed_inr: v,
    quarterly_spend_inr: round2(v * sku.quarterly_qty),
    vs_q4_delta_inr: round2(v - sku.q4_baseline_inr),
    vs_q4_delta_pct: round2(((v - sku.q4_baseline_inr) / sku.q4_baseline_inr) * 100),
    normalization_formula: `${l.normalization_formula} → ${note}`,
  };
}

const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

// ---------------------------------------------------------------------------
// 2. Full pipeline: convert → buyer value overrides → peer medians → trust gate → buyer statuses
// ---------------------------------------------------------------------------
export function buildQuoteLines(raws: RawQuoteLine[], approvals: BuyerApproval[] = [], ctx = defaultContext()): NormalizedLine[] {
  let lines = raws.map((r) => convert(r, ctx));
  const key = (s: string, v: string) => `${s}|${v}`;
  const byLine = new Map<string, BuyerApproval[]>();
  for (const a of approvals) {
    const k = key(a.sku_id, a.vendor_id);
    byLine.set(k, [...(byLine.get(k) ?? []), a]);
  }

  // Value-changing actions first, so medians and flags see the buyer's numbers.
  lines = lines.map((l) => {
    const acts = byLine.get(key(l.sku_id, l.vendor_id));
    if (!acts) return l;
    const sku = ctx.skus.get(l.sku_id)!;
    let out = l;
    for (const a of acts) {
      if (a.action === "OVERRIDE_RATE" && a.new_value != null) {
        out = recompute({ ...out, is_quoted: true }, sku, a.new_value, `buyer override ${inr(a.new_value)}/box`);
      } else if (a.action === "UPDATE_FREIGHT" && a.new_value != null && out.effective_landed_inr != null) {
        const landed = out.effective_landed_inr - out.freight_inr_per_box + a.new_value;
        out = recompute({ ...out, freight_inr_per_box: round2(a.new_value) }, sku, landed, `buyer freight ${inr(a.new_value)}/box`);
      } else if (a.action === "WAIVE_SPEC") {
        out = { ...out, spec_waived: true };
      }
    }
    return out;
  });

  // Peer median per SKU across the *other* quoted vendors.
  const bySku = new Map<string, NormalizedLine[]>();
  for (const l of lines) bySku.set(l.sku_id, [...(bySku.get(l.sku_id) ?? []), l]);

  return lines.map((l) => {
    const sku = ctx.skus.get(l.sku_id)!;
    const peers = (bySku.get(l.sku_id) ?? []).filter((p) => p.vendor_id !== l.vendor_id && p.effective_landed_inr != null);
    const peerMedian = median(peers.map((p) => p.effective_landed_inr!));
    const flags: FlagCode[] = [];
    const rules = new Set(l.kg_rules_applied);
    let status: LineStatus;

    if (!l.is_quoted) {
      flags.push("MISSING_LINE");
      status = "MISSING_LINE";
    } else {
      const landed = l.effective_landed_inr!;
      if (l.confidence < MIN_CONFIDENCE) flags.push("LOW_CONFIDENCE");
      if (Math.abs(landed - sku.q4_baseline_inr) / sku.q4_baseline_inr > Q4_BAND) flags.push("PRICE_OUTLIER_VS_Q4");
      if (peerMedian != null && Math.abs(landed - peerMedian) / peerMedian > PEER_BAND) flags.push("PRICE_OUTLIER_VS_PEER_MEDIAN");
      if (l.raw_uom === "usd_per_1000") flags.push("FX_CONVERSION");
      if (l.raw_uom === "per_bundle_25") flags.push("BUNDLE_CONVERSION");
      if (l.raw_uom === "same_as_q4") flags.push("HISTORICAL_FALLBACK");
      const vendor = ctx.vendors.get(l.vendor_id)!;
      const inferredFreight = l.raw_uom !== "same_as_q4" && (vendor.freight_terms === "extra_beyond_40km" || vendor.freight_terms === "ex_works") && l.freight_inr_per_box > 0;
      if (inferredFreight) flags.push("INFERRED_FREIGHT");
      const specDev = l.extracted_bf != null && l.extracted_bf < sku.required_bf;
      if (specDev) { flags.push("SPEC_DEVIATION"); rules.add("RULE-SPEC-01"); }
      if (flags.some((f) => f !== "SPEC_DEVIATION")) rules.add("RULE-TRUST-01");

      if (specDev && !l.spec_waived) status = "SPEC_DEVIATION";
      else if (l.raw_uom === "same_as_q4") status = "HISTORICAL_FALLBACK";
      else if (flags.filter((f) => f !== "SPEC_DEVIATION").length) status = "PENDING_REVIEW";
      else status = "AUTO_VERIFIED";
    }

    // Buyer decisions settle the status (latest wins).
    for (const a of byLine.get(key(l.sku_id, l.vendor_id)) ?? []) {
      if (a.action === "DISQUALIFY") status = "DISQUALIFIED";
      else if (a.action === "OVERRIDE_RATE" || a.action === "UPDATE_FREIGHT") status = "BUYER_OVERRIDDEN";
      else if (a.action === "APPROVE" && status !== "SPEC_DEVIATION" && status !== "MISSING_LINE") status = "BUYER_APPROVED";
      else if (a.action === "WAIVE_SPEC" && l.is_quoted) status = "BUYER_APPROVED";
    }

    return {
      ...l,
      peer_median_inr: peerMedian == null ? null : round2(peerMedian),
      flags,
      status,
      kg_rules_applied: [...rules],
    };
  });
}

/** A line the award engine may use: quoted, not disqualified, spec ok or waived. */
export const isValidLine = (l: NormalizedLine) =>
  l.is_quoted && l.status !== "DISQUALIFIED" && l.status !== "MISSING_LINE" && l.status !== "SPEC_DEVIATION";

export const OPEN_STATUSES: LineStatus[] = ["PENDING_REVIEW", "SPEC_DEVIATION", "HISTORICAL_FALLBACK", "MISSING_LINE"];

// ---------------------------------------------------------------------------
// 3. Vendor basket comparison (apples to apples)
// ---------------------------------------------------------------------------
export interface VendorSummary {
  vendor_id: string;
  vendor_name: string;
  qualified: boolean;
  quoted_lines: number;
  valid_lines: number;
  spec_deviations: number;
  missing_lines: number;
  open_flags: number;
  comparable_total_inr: number; // valid lines only
  full_basket_total_inr: number; // valid + imputed (highest qualified peer rate)
  imputed_lines: string[];
  rebate_eligible_on_full_basket: boolean;
  rank: number;
}

export function vendorSummaries(lines: NormalizedLine[], ctx = defaultContext()): VendorSummary[] {
  const qualifiedIds = new Set([...ctx.vendors.values()].filter(isQualifiedVendor).map((v) => v.vendor_id));
  const out: VendorSummary[] = [...ctx.vendors.values()].map((v) => {
    const mine = lines.filter((l) => l.vendor_id === v.vendor_id);
    const valid = mine.filter(isValidLine);
    let full = 0;
    const imputed: string[] = [];
    for (const sku of ctx.skus.values()) {
      const own = valid.find((l) => l.sku_id === sku.sku_id);
      if (own) { full += own.quarterly_spend_inr!; continue; }
      const peerRates = lines
        .filter((l) => l.sku_id === sku.sku_id && l.vendor_id !== v.vendor_id && qualifiedIds.has(l.vendor_id) && isValidLine(l))
        .map((l) => l.effective_landed_inr!);
      const rate = peerRates.length ? Math.max(...peerRates) : sku.q4_baseline_inr;
      full += rate * sku.quarterly_qty;
      imputed.push(sku.sku_id);
    }
    return {
      vendor_id: v.vendor_id,
      vendor_name: v.vendor_name,
      qualified: isQualifiedVendor(v),
      quoted_lines: mine.filter((l) => l.is_quoted).length,
      valid_lines: valid.length,
      spec_deviations: mine.filter((l) => l.status === "SPEC_DEVIATION").length,
      missing_lines: mine.filter((l) => !l.is_quoted).length,
      open_flags: mine.filter((l) => OPEN_STATUSES.includes(l.status)).length,
      comparable_total_inr: round2(valid.reduce((a, l) => a + l.quarterly_spend_inr!, 0)),
      full_basket_total_inr: round2(full),
      imputed_lines: imputed,
      rebate_eligible_on_full_basket: v.rebate_threshold_inr > 0 && full >= v.rebate_threshold_inr,
      rank: 0,
    };
  });
  out.sort((a, b) => Number(b.qualified) - Number(a.qualified) || a.full_basket_total_inr - b.full_basket_total_inr);
  out.forEach((s, i) => (s.rank = i + 1));
  return out;
}

// ---------------------------------------------------------------------------
// 4. Award scenarios (RULE-AWARD-01/02, RULE-NORM-05 rebate)
// ---------------------------------------------------------------------------
export interface Allocation { sku_id: string; vendor_id: string; landed_inr: number; spend_inr: number; status: LineStatus }
export interface AwardScenario {
  key: "q4_baseline" | "best_single_qualified" | "uncapped_l1_qualified" | "capped_55_l1_qualified";
  label: string;
  gross_total_inr: number;
  rebate_inr: number;
  net_total_inr: number;
  savings_vs_q4_inr: number;
  savings_vs_q4_pct: number;
  vendor_shares: Record<string, number>; // share of gross spend, 0..1
  allocations: Allocation[];
  unreviewed_lines: number; // allocated lines still awaiting buyer review
  notes: string[];
}

function finalize(key: AwardScenario["key"], label: string, allocations: Allocation[], ctx: EngineContext, notes: string[] = []): AwardScenario {
  const gross = allocations.reduce((a, x) => a + x.spend_inr, 0);
  const byVendor: Record<string, number> = {};
  for (const a of allocations) byVendor[a.vendor_id] = (byVendor[a.vendor_id] ?? 0) + a.spend_inr;
  let rebate = 0;
  for (const [vid, spend] of Object.entries(byVendor)) {
    const v = ctx.vendors.get(vid);
    if (v && v.rebate_pct > 0 && spend >= v.rebate_threshold_inr) {
      rebate += spend * v.rebate_pct;
      notes.push(`${v.short_name} ${(v.rebate_pct * 100).toFixed(1)}% rebate applies (awarded ₹${Math.round(spend).toLocaleString("en-IN")} ≥ threshold)`);
    } else if (v && v.rebate_pct > 0) {
      notes.push(`${v.short_name} rebate NOT triggered (awarded ₹${Math.round(spend).toLocaleString("en-IN")} < ₹${v.rebate_threshold_inr.toLocaleString("en-IN")})`);
    }
  }
  const q4 = [...ctx.skus.values()].reduce((a, s) => a + s.est_qtr_spend_inr, 0);
  const net = gross - rebate;
  return {
    key,
    label,
    gross_total_inr: round2(gross),
    rebate_inr: round2(rebate),
    net_total_inr: round2(net),
    savings_vs_q4_inr: round2(q4 - net),
    savings_vs_q4_pct: round2(((q4 - net) / q4) * 100),
    vendor_shares: Object.fromEntries(Object.entries(byVendor).map(([k, s]) => [k, gross ? s / gross : 0])),
    allocations,
    unreviewed_lines: allocations.filter((a) => OPEN_STATUSES.includes(a.status)).length,
    notes,
  };
}

const alloc = (l: NormalizedLine): Allocation => ({
  sku_id: l.sku_id, vendor_id: l.vendor_id, landed_inr: l.effective_landed_inr!, spend_inr: l.quarterly_spend_inr!, status: l.status,
});

export function computeAwardScenarios(lines: NormalizedLine[], ctx = defaultContext(), cap = CONCENTRATION_CAP): AwardScenario[] {
  const qualified = new Set([...ctx.vendors.values()].filter(isQualifiedVendor).map((v) => v.vendor_id));
  const eligible = lines.filter((l) => qualified.has(l.vendor_id) && isValidLine(l));
  const skuIds = [...ctx.skus.keys()];

  // Q4 baseline: last quarter's winners at the PO rate.
  const q4Alloc: Allocation[] = ctx.history
    .filter((h) => h.event_id === Q4_EVENT_ID && h.won_line)
    .map((h) => ({ sku_id: h.sku_id, vendor_id: h.vendor_id, landed_inr: h.landed_inr, spend_inr: round2(h.landed_inr * ctx.skus.get(h.sku_id)!.quarterly_qty), status: "AUTO_VERIFIED" as LineStatus }));
  const q4 = finalize("q4_baseline", "Q4 FY26 baseline (BF-18 basis on 6 SKUs)", q4Alloc, ctx);

  // Best single qualified vendor that can supply all 30 valid lines.
  const singles = [...qualified]
    .map((vid) => ({ vid, ls: eligible.filter((l) => l.vendor_id === vid) }))
    .filter((x) => x.ls.length === skuIds.length)
    .map((x) => finalize("best_single_qualified", `Best single qualified vendor (${ctx.vendors.get(x.vid)!.short_name})`, x.ls.map(alloc), ctx));
  singles.sort((a, b) => a.net_total_inr - b.net_total_inr);
  const best = singles[0] ?? finalize("best_single_qualified", "Best single qualified vendor (none can supply 30/30)", [], ctx);

  // Uncapped L1 among qualified, valid lines.
  const l1 = new Map<string, NormalizedLine>();
  for (const sid of skuIds) {
    const opts = eligible.filter((l) => l.sku_id === sid).sort((a, b) => a.effective_landed_inr! - b.effective_landed_inr!);
    if (opts[0]) l1.set(sid, opts[0]);
  }
  const uncapped = finalize("uncapped_l1_qualified", "Cheapest qualified per line (uncapped)", [...l1.values()].map(alloc), ctx);

  // Capped: greedy reallocation, cheapest premium per rupee moved first.
  const current = new Map(l1);
  const notes: string[] = [];
  const shareOf = () => {
    const by: Record<string, number> = {};
    let tot = 0;
    for (const l of current.values()) { by[l.vendor_id] = (by[l.vendor_id] ?? 0) + l.quarterly_spend_inr!; tot += l.quarterly_spend_inr!; }
    return { by, tot };
  };
  for (let guard = 0; guard < 200; guard++) {
    const { by, tot } = shareOf();
    const over = Object.entries(by).find(([, s]) => s / tot > cap + 1e-9);
    if (!over) break;
    const [overVid] = over;
    let bestMove: { sid: string; to: NormalizedLine; score: number } | null = null;
    for (const [sid, cur] of current) {
      if (cur.vendor_id !== overVid) continue;
      for (const alt of eligible.filter((l) => l.sku_id === sid && l.vendor_id !== overVid)) {
        const altShare = ((by[alt.vendor_id] ?? 0) + alt.quarterly_spend_inr!) / tot;
        if (altShare > cap) continue;
        const premium = alt.quarterly_spend_inr! - cur.quarterly_spend_inr!;
        const score = premium / cur.quarterly_spend_inr!;
        if (!bestMove || score < bestMove.score) bestMove = { sid, to: alt, score };
      }
    }
    if (!bestMove) { notes.push(`Cap infeasible: no qualified alternative can absorb ${ctx.vendors.get(overVid)!.short_name}'s lines`); break; }
    const from = current.get(bestMove.sid)!;
    notes.push(`Moved ${bestMove.sid} ${ctx.vendors.get(from.vendor_id)!.short_name} → ${ctx.vendors.get(bestMove.to.vendor_id)!.short_name} (+₹${Math.round(bestMove.to.quarterly_spend_inr! - from.quarterly_spend_inr!).toLocaleString("en-IN")})`);
    current.set(bestMove.sid, bestMove.to);
  }
  const capped = finalize("capped_55_l1_qualified", `Cheapest qualified per line, ≤ ${Math.round(cap * 100)}% per vendor`, [...current.values()].map(alloc), ctx, notes);

  return [q4, best, uncapped, capped];
}

// ---------------------------------------------------------------------------
// 5. Approval queue summary
// ---------------------------------------------------------------------------
export function queueSummary(lines: NormalizedLine[]) {
  const open = lines.filter((l) => OPEN_STATUSES.includes(l.status));
  const byVendor: Record<string, number> = {};
  const byFlag: Record<string, number> = {};
  for (const l of open) {
    byVendor[l.vendor_id] = (byVendor[l.vendor_id] ?? 0) + 1;
    for (const f of l.flags) byFlag[f] = (byFlag[f] ?? 0) + 1;
  }
  return { open: open.length, byVendor, byFlag };
}

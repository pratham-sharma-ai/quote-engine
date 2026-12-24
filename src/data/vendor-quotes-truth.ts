// Ground truth of what each vendor's messy file says, line by line.
// Used to (a) generate the 5 artifacts and (b) test the engine offline.
// The live app never reads this for extraction: Claude reads the files.
import type { RawQuoteLine, RawUom } from "@/lib/types";
import { SKUS, h01 } from "./company-seed";

const r2 = (n: number) => Math.round(n * 100) / 100;
const num = (id: string) => Number(id.slice(-3));
const isUpgrade = (id: string) => SKUS.find((s) => s.sku_id === id)!.q4_spec_bf < SKUS.find((s) => s.sku_id === id)!.required_bf;

function line(p: Partial<RawQuoteLine> & Pick<RawQuoteLine, "sku_id" | "vendor_id">): RawQuoteLine {
  return {
    raw_quoted_value: null,
    raw_uom: "per_box",
    raw_currency: "INR",
    extracted_bf: null,
    extracted_ply: null,
    confidence: 0.97,
    source_location: "",
    source_excerpt: "",
    ...p,
  };
}

// ---------- V1 Bengal: xlsx, 30/30, 12 rows in ₹/100 pcs, delivered ----------
export const BENGAL_PER_100 = new Set([1, 2, 3, 4, 6, 7, 8, 9, 11, 13, 15, 30]);
export const bengalTruth = (): RawQuoteLine[] =>
  SKUS.map((s, i) => {
    const f = isUpgrade(s.sku_id) ? 1 + (0.02 + 0.02 * h01(i, 11)) : 1 - (0.01 + 0.02 * h01(i, 11));
    const perBox = r2(s.q4_baseline_inr * f);
    const per100 = BENGAL_PER_100.has(num(s.sku_id));
    return line({
      sku_id: s.sku_id,
      vendor_id: "VND-BENGAL",
      raw_quoted_value: per100 ? r2(perBox * 100) : perBox,
      raw_uom: per100 ? "per_100_pcs" : "per_box",
      extracted_bf: s.required_bf,
      extracted_ply: s.ply,
      source_location: `Pricing_Schedule!row ${6 + i}`,
      source_excerpt: per100 ? `${r2(perBox * 100).toFixed(2)} (Rs/100 pcs)` : `${perBox.toFixed(2)} (Rs/box)`,
    });
  });

// ---------- V2 Eastern: PDF, headline 5–8% below Q4, BF-18 on Rusk, footnotes ----------
export const easternTruth = (): RawQuoteLine[] =>
  SKUS.map((s, i) => {
    const perBox = r2(s.q4_baseline_inr * (1 - (0.05 + 0.03 * h01(i, 23))));
    const rusk = num(s.sku_id) >= 16 && num(s.sku_id) <= 20;
    return line({
      sku_id: s.sku_id,
      vendor_id: "VND-EASTERN",
      raw_quoted_value: perBox,
      extracted_bf: rusk ? 18 : s.required_bf,
      extracted_ply: s.ply,
      source_location: i < 15 ? "p.1 rate table" : "p.2 rate table",
      source_excerpt: `${s.sku_id} · ${s.ply}-ply · BF-${rusk ? 18 : s.required_bf} · ₹${perBox.toFixed(2)}`,
    });
  });
export const EASTERN_FOOTNOTES = {
  stereo: "(a) One-time stereo plate & die setup charge of ₹4,500 per SKU, billed with first PO.",
  rebate: "(b) 3.5% volume rebate applies only if total awarded quarterly PO value equals or exceeds ₹1,10,00,000.",
  spec: "(c) Rusk cartons quoted on our standard BF-18 board (as per previous contract).",
  freight: "(d) Plant 2 (Howrah) gate deliveries attract a ₹0.65/box freight surcharge. Plant 1 delivered free.",
};

// ---------- V3 Surya: docx prose, 27/30 (no die-cut), delivered ----------
export const suryaTruth = (): RawQuoteLine[] =>
  SKUS.map((s, i) => {
    const n = num(s.sku_id);
    if (n >= 21 && n <= 23)
      return line({
        sku_id: s.sku_id, vendor_id: "VND-SURYA", raw_uom: "missing", confidence: 0.95,
        source_location: "para 5", source_excerpt: "We regret we cannot quote the die-cut display trays (no flatbed die-cutter).",
      });
    const f = isUpgrade(s.sku_id) ? 1 + (0.01 + 0.02 * h01(i, 31)) : 1 - 0.02 * h01(i, 31);
    const perBox = r2(s.q4_baseline_inr * f);
    return line({
      sku_id: s.sku_id, vendor_id: "VND-SURYA", raw_quoted_value: perBox,
      extracted_bf: s.required_bf, extracted_ply: s.ply, confidence: 0.93,
      source_location: `para ${1 + Math.floor(i / 7)}`,
      source_excerpt: `Rs. ${perBox.toFixed(2)} delivered for ${s.product_name.split(" (")[0]}`,
    });
  });

// ---------- V4 Ganesh: tilted WhatsApp photo, 23/30, 4 per-bundle lines, 2 smudges, ex-godown ----------
export const GANESH_BUNDLE = new Set([2, 7, 11, 13]);
export const GANESH_SKIPPED = new Set([21, 22, 23, 26, 27, 28, 29]);
/** Smudged digits: true value on the card vs the plausible misreading. */
export const GANESH_SMUDGES: Record<string, { trueValue: number; misread: number }> = {
  "CA-COR-006": { trueValue: 17.9, misread: 13.9 },
  "CA-COR-018": { trueValue: 33.4, misread: 23.4 }, // first digit smudged: 3 vs 2
};
export const ganeshTruth = (): RawQuoteLine[] =>
  SKUS.map((s, i) => {
    const n = num(s.sku_id);
    if (GANESH_SKIPPED.has(n))
      return line({ sku_id: s.sku_id, vendor_id: "VND-GANESH", raw_uom: "missing", confidence: 0.9, source_location: "rate card", source_excerpt: "(not listed)" });
    const smudge = GANESH_SMUDGES[s.sku_id];
    const perBox = smudge ? smudge.trueValue : r2(s.q4_baseline_inr * (1 - (0.03 + 0.05 * h01(i, 41))));
    const bundle = GANESH_BUNDLE.has(n);
    const uom: RawUom = bundle ? "per_bundle_25" : "per_box";
    return line({
      sku_id: s.sku_id, vendor_id: "VND-GANESH",
      raw_quoted_value: bundle ? Math.round(perBox * 25) : perBox, // photo prints whole rupees per bundle
      raw_uom: uom, extracted_ply: s.ply,
      confidence: smudge ? 0.6 : 0.88,
      alternative_readings: smudge ? [smudge.trueValue, smudge.misread] : undefined,
      source_location: `rate card row ${i + 1}${smudge ? " (smudged)" : ""}`,
      source_excerpt: bundle ? `${Math.round(perBox * 25)}/bdl (25 pcs)` : `₹${perBox.toFixed(2)}`,
    });
  });
/** Worst case: Claude reads the smudge confidently and wrong. Used to prove the deterministic gate. */
export const ganeshMisreadWorstCase = (): RawQuoteLine[] =>
  ganeshTruth().map((l) => {
    const sm = GANESH_SMUDGES[l.sku_id];
    return sm ? { ...l, raw_quoted_value: sm.misread, confidence: 0.92, alternative_readings: undefined } : l;
  });

// ---------- V5 Hooghly: call transcript (₹/kg, freight extra >40 km, "rest same as last year") + USD addendum ----------
export const HOOGHLY_USD: Record<number, number> = { 26: 312, 27: 298, 28: 326, 29: 605 };
export const hooghlyTruth = (): RawQuoteLine[] =>
  SKUS.map((s) => {
    const n = num(s.sku_id);
    if (HOOGHLY_USD[n])
      return line({
        sku_id: s.sku_id, vendor_id: "VND-HOOGHLY", raw_quoted_value: HOOGHLY_USD[n], raw_uom: "usd_per_1000", raw_currency: "USD",
        extracted_bf: s.required_bf, extracted_ply: s.ply, confidence: 0.95,
        source_location: "WhatsApp export addendum", source_excerpt: `${s.sku_id}: USD ${HOOGHLY_USD[n]} / 1000`,
      });
    if (n >= 21 && n <= 23)
      return line({
        sku_id: s.sku_id, vendor_id: "VND-HOOGHLY", raw_uom: "same_as_q4", extracted_bf: s.required_bf, extracted_ply: s.ply, confidence: 0.9,
        source_location: "call transcript 02:41", source_excerpt: "rest same as last year",
      });
    const rate = s.ply >= 5 ? 42 : 38;
    return line({
      sku_id: s.sku_id, vendor_id: "VND-HOOGHLY", raw_quoted_value: rate, raw_uom: "per_kg",
      extracted_bf: s.required_bf, extracted_ply: s.ply, confidence: 0.94,
      source_location: "call transcript 01:12",
      source_excerpt: `₹${rate}/kg for the ${s.ply >= 5 ? "5-ply" : "3-ply"}, freight extra beyond 40 km from our Bandel godown`,
    });
  });

export const allTruth = (): RawQuoteLine[] => [...bengalTruth(), ...easternTruth(), ...suryaTruth(), ...ganeshTruth(), ...hooghlyTruth()];

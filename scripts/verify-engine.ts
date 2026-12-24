// Verifies every number the plan promises, using ground-truth vendor lines (no AI).
// Run: npm run verify
import path from "node:path";
import initSqlJs from "sql.js";
import { SKUS, VENDORS, seedIntegrity } from "../src/data/company-seed";
import { allTruth, ganeshMisreadWorstCase, bengalTruth, easternTruth, suryaTruth, hooghlyTruth } from "../src/data/vendor-quotes-truth";
import { buildQuoteLines, computeAwardScenarios, isQualifiedVendor, queueSummary, vendorSummaries } from "../src/lib/normalize";
import { buildDatabase, runReadOnly } from "../src/lib/db-hydrate";
import { guardReadOnlySql } from "../src/lib/sql-guard";
import type { NormalizedLine } from "../src/lib/types";
import fs from "node:fs";
import { contextWithTerms, toRawLines } from "../src/lib/extraction-map";
import { printAccuracy, scoreExtraction } from "../src/lib/score-extraction";

let failures = 0;
const check = (name: string, ok: boolean, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
  if (!ok) failures++;
};
const near = (a: number, b: number, eps = 0.005) => Math.abs(a - b) <= eps;
const lakh = (n: number) => `₹${(n / 1e5).toFixed(2)}L`;
const get = (ls: NormalizedLine[], sku: string, v: string) => ls.find((l) => l.sku_id === sku && l.vendor_id === v)!;

async function main() {
  // ---- Seed integrity ----
  const s = seedIntegrity();
  check("30 SKUs", SKUS.length === 30);
  check("Total baseline = ₹4,23,80,000", s.total === 42380000, `${s.total}`);
  check("Total boxes = 19,62,000", s.boxes === 1962000, `${s.boxes}`);
  check("Plant 1 = ₹2,62,46,000 (61.9%)", s.p1 === 26246000 && near(s.p1Pct, 0.619, 0.0005), `${s.p1}`);
  check("Plant 2 qty = 7,32,000", s.p2Qty === 732000);
  check("Questionnaire scores 95/87/80/33/90", JSON.stringify(Object.values(s.qScores)) === "[95,87,80,33,90]", JSON.stringify(s.qScores));
  check("Bengal won 14 lines in Q4", s.bengalWon === 14);

  // ---- Normalized lines from ground truth ----
  const lines = buildQuoteLines(allTruth());
  check("150 quote lines (30 × 5)", lines.length === 150);

  // Bengal per-100 conversion
  const b1 = get(lines, "CA-COR-001", "VND-BENGAL");
  check("Bengal ₹/100 pcs ÷ 100", b1.raw_uom === "per_100_pcs" && near(b1.base_inr_per_box!, b1.raw_quoted_value! / 100), `${b1.raw_quoted_value} → ${b1.base_inr_per_box}`);
  check("Bengal 12 rows in ₹/100 pcs", bengalTruth().filter((l) => l.raw_uom === "per_100_pcs").length === 12);

  // Hooghly ranges
  const hoo = lines.filter((l) => l.vendor_id === "VND-HOOGHLY");
  const three = ["001", "002", "003", "004", "006", "007", "008", "009", "011", "013", "015"].map((n) => get(lines, `CA-COR-${n}`, "VND-HOOGHLY").vs_q4_delta_inr!);
  const five = ["005", "010", "012", "014", "016", "017", "018", "019", "020", "024", "025"].map((n) => get(lines, `CA-COR-${n}`, "VND-HOOGHLY").vs_q4_delta_inr!);
  check("Hooghly 3-ply range −0.82 … +0.28", near(Math.min(...three), -0.82) && near(Math.max(...three), 0.28), `${Math.min(...three)} … ${Math.max(...three)}`);
  check("Hooghly 5-ply range 0.00 … +0.78", near(Math.min(...five), 0) && near(Math.max(...five), 0.78), `${Math.min(...five)} … ${Math.max(...five)}`);
  const h30 = get(lines, "CA-COR-030", "VND-HOOGHLY");
  check("CA-COR-030 Hooghly ₹7.68 (+₹1.38, +21.9%)", near(h30.effective_landed_inr!, 7.68) && near(h30.vs_q4_delta_inr!, 1.38) && near(h30.vs_q4_delta_pct!, 21.9, 0.05), `${h30.effective_landed_inr} ${h30.vs_q4_delta_pct}%`);
  check("CA-COR-030 flagged PRICE_OUTLIER_VS_Q4", h30.flags.includes("PRICE_OUTLIER_VS_Q4"));
  const usd = ["026", "027", "028", "029"].map((n) => get(lines, `CA-COR-${n}`, "VND-HOOGHLY").base_inr_per_box);
  check("USD/1000 → ₹26.96 / 25.75 / 28.17 / 52.27", JSON.stringify(usd) === "[26.96,25.75,28.17,52.27]", JSON.stringify(usd));
  const h21 = get(lines, "CA-COR-021", "VND-HOOGHLY");
  check("'Same as last year' → Hooghly's own Q4 quote, HISTORICAL_FALLBACK", h21.status === "HISTORICAL_FALLBACK" && h21.effective_landed_inr! > 13.4, h21.normalization_formula);
  check("All Hooghly per-kg lines carry INFERRED_FREIGHT", hoo.filter((l) => l.raw_uom === "per_kg").every((l) => l.flags.includes("INFERRED_FREIGHT")));

  // Eastern
  const east = lines.filter((l) => l.vendor_id === "VND-EASTERN");
  const surchargeTotal = east.filter((l) => SKUS.find((x) => x.sku_id === l.sku_id)!.plant === "Plant 2 (Howrah)")
    .reduce((a, l) => a + 0.65 * SKUS.find((x) => x.sku_id === l.sku_id)!.quarterly_qty, 0);
  check("Eastern Plant 2 surcharge = ₹4,75,800", near(surchargeTotal, 475800, 0.5), `${surchargeTotal}`);
  const stereoTotal = east.reduce((a, l) => a + l.stereo_amortized_inr * SKUS.find((x) => x.sku_id === l.sku_id)!.quarterly_qty, 0);
  check("Eastern stereo total ≈ ₹1,35,000 (~₹0.07/box)", near(stereoTotal, 135000, 5) && near(135000 / 1962000, 0.0688, 0.001), `${stereoTotal.toFixed(0)}`);
  const eastDev = east.filter((l) => l.status === "SPEC_DEVIATION").map((l) => l.sku_id);
  check("Eastern SPEC_DEVIATION on all 5 Rusk SKUs (016–020)", JSON.stringify(eastDev) === JSON.stringify(["016", "017", "018", "019", "020"].map((n) => `CA-COR-${n}`)), eastDev.join(","));
  const ruskSlice = SKUS.filter((x) => eastDev.includes(x.sku_id)).reduce((a, x) => a + x.est_qtr_spend_inr, 0);
  check("Rusk Q4 slice = ₹91,14,000", ruskSlice === 9114000, `${ruskSlice}`);

  // Surya coverage
  check("Surya 27/30 with 021–023 MISSING_LINE", suryaTruth().filter((l) => l.raw_uom !== "missing").length === 27 &&
    ["021", "022", "023"].every((n) => get(lines, `CA-COR-${n}`, "VND-SURYA").status === "MISSING_LINE"));

  // Ganesh: honest read vs confident misread
  const g = lines.filter((l) => l.vendor_id === "VND-GANESH");
  // CA-COR-030 is excluded on purpose: flat ex-godown freight on a ₹6 pad is a real outlier (same trap as Hooghly).
  const gNormal = g.filter((l) => l.is_quoted && !["CA-COR-006", "CA-COR-018", "CA-COR-030"].includes(l.sku_id));
  const gOutliers = gNormal.filter((l) => l.flags.includes("PRICE_OUTLIER_VS_Q4") || l.flags.includes("PRICE_OUTLIER_VS_PEER_MEDIAN"));
  check("Ganesh normal lines: no outlier noise", gOutliers.length === 0, gOutliers.map((l) => `${l.sku_id} ${l.vs_q4_delta_pct}%`).join(", ") || "0 flagged");
  check("Ganesh CA-COR-030 freight-on-light-pad flagged vs peers", get(lines, "CA-COR-030", "VND-GANESH").flags.includes("PRICE_OUTLIER_VS_PEER_MEDIAN"));
  const honest = get(lines, "CA-COR-006", "VND-GANESH");
  check("Smudge read honestly → LOW_CONFIDENCE + alternatives", honest.flags.includes("LOW_CONFIDENCE") && (honest.alternative_readings?.length ?? 0) === 2);
  const worst = buildQuoteLines([...bengalTruth(), ...easternTruth(), ...suryaTruth(), ...ganeshMisreadWorstCase(), ...hooghlyTruth()]);
  for (const sku of ["CA-COR-006", "CA-COR-018"]) {
    const l = get(worst, sku, "VND-GANESH");
    check(`Confident misread ${sku} (${l.raw_quoted_value}) caught by BOTH outlier checks`, l.flags.includes("PRICE_OUTLIER_VS_Q4") && l.flags.includes("PRICE_OUTLIER_VS_PEER_MEDIAN") && l.status === "PENDING_REVIEW",
      `${l.vs_q4_delta_pct}% vs Q4, peer median ${l.peer_median_inr}`);
  }

  // Vendor ranking
  const sums = vendorSummaries(lines);
  console.log("\nVendor ranking (full basket, missing/deviation lines imputed at highest qualified peer rate):");
  for (const v of sums) console.log(`  #${v.rank} ${v.vendor_name.padEnd(30)} ${v.qualified ? "QUALIFIED" : "KNOCKOUT "} valid ${v.valid_lines}/30  comparable ${lakh(v.comparable_total_inr)}  full-basket ${lakh(v.full_basket_total_inr)}  open ${v.open_flags}`);
  check("Ganesh (knockout) ranked last", sums[sums.length - 1].vendor_id === "VND-GANESH");
  const surya = sums.find((x) => x.vendor_id === "VND-SURYA")!;
  check("Surya 27/30 never looks cheaper than its full basket", surya.comparable_total_inr < surya.full_basket_total_inr);

  // Award scenarios
  const sc = computeAwardScenarios(lines);
  console.log("\nAward scenarios:");
  for (const x of sc) {
    const shares = Object.entries(x.vendor_shares).map(([k, v]) => `${VENDORS.find((y) => y.vendor_id === k)!.short_name} ${(v * 100).toFixed(1)}%`).join(", ");
    console.log(`  ${x.label.padEnd(52)} net ${lakh(x.net_total_inr)}  saves ${lakh(x.savings_vs_q4_inr)} (${x.savings_vs_q4_pct}%)  [${shares}]  unreviewed ${x.unreviewed_lines}`);
    for (const n of x.notes) console.log(`      · ${n}`);
  }
  check("Q4 baseline scenario = ₹4,23,80,000", near(sc[0].net_total_inr, 42380000, 0.5));
  const capped = sc.find((x) => x.key === "capped_55_l1_qualified")!;
  check("Capped scenario: every vendor ≤ 55%", Object.values(capped.vendor_shares).every((v) => v <= 0.55 + 1e-9));
  check("Capped scenario covers all 30 SKUs", capped.allocations.length === 30);
  const uncapped = sc.find((x) => x.key === "uncapped_l1_qualified")!;
  check("L1 excludes Ganesh and Eastern Rusk deviations", !uncapped.allocations.some((a) => a.vendor_id === "VND-GANESH" || (a.vendor_id === "VND-EASTERN" && ["016", "017", "018", "019", "020"].some((n) => a.sku_id === `CA-COR-${n}`))));
  check("Capped ≥ uncapped gross", capped.gross_total_inr >= uncapped.gross_total_inr - 0.01);

  // Buyer approvals change numbers deterministically
  const withApproval = buildQuoteLines(allTruth(), [
    { approval_id: "A1", sku_id: "CA-COR-030", vendor_id: "VND-HOOGHLY", action: "UPDATE_FREIGHT", new_value: 0.6, reason: "Hooghly confirmed ₹0.60/box on call", actor: "Buyer", created_at: new Date().toISOString() },
    { approval_id: "A2", sku_id: "CA-COR-016", vendor_id: "VND-EASTERN", action: "DISQUALIFY", reason: "BF-18 not acceptable", actor: "Buyer", created_at: new Date().toISOString() },
  ]);
  const a30 = get(withApproval, "CA-COR-030", "VND-HOOGHLY");
  check("UPDATE_FREIGHT recomputes landed (₹5.88 + ₹0.60 = ₹6.48)", near(a30.effective_landed_inr!, 6.48) && a30.status === "BUYER_OVERRIDDEN", `${a30.effective_landed_inr}`);
  check("DISQUALIFY sets status", get(withApproval, "CA-COR-016", "VND-EASTERN").status === "DISQUALIFIED");

  // Queue noise
  const q = queueSummary(lines);
  console.log(`\nApproval queue: ${q.open} open lines`);
  console.log("  by vendor:", JSON.stringify(q.byVendor));
  console.log("  by flag:  ", JSON.stringify(q.byFlag));

  // SQLite hydration + guard
  const SQL = await initSqlJs({ locateFile: () => path.join(process.cwd(), "node_modules/sql.js/dist/sql-wasm.wasm") });
  const t0 = performance.now();
  const db = buildDatabase(SQL, { lines, approvals: [], audit: [] });
  const hydrateMs = Math.round(performance.now() - t0);
  const cnt = runReadOnly(db, "SELECT COUNT(*) AS n FROM quote_lines");
  check(`SQLite hydrated (${hydrateMs} ms), 150 quote_lines`, cnt.rows[0][0] === 150);
  const tot = runReadOnly(db, "SELECT SUM(est_qtr_spend_inr) FROM skus;");
  check("SQL total baseline = 42380000", tot.rows[0][0] === 42380000);
  const hist = runReadOnly(db, "WITH x AS (SELECT vendor_id, participation_status FROM historical_event_vendors) SELECT COUNT(*) FROM x WHERE participation_status <> 'QUOTED'");
  check("Moat query: 3 vendors did not quote in Q4", hist.rows[0][0] === 3);
  for (const bad of ["DELETE FROM skus", "SELECT 1; DROP TABLE skus", "PRAGMA table_info(skus)", "ATTACH 'x' AS y", "UPDATE skus SET ply=1"]) {
    check(`Guard blocks: ${bad}`, !guardReadOnlySql(bad).ok);
  }
  check("Guard allows keywords inside strings", guardReadOnlySql("SELECT * FROM kg_rules WHERE summary LIKE '%UPDATE%'").ok);
  let threw = false;
  try { runReadOnly(db, "SELECT nope FROM skus"); } catch (e) { threw = String(e).includes("no such column"); }
  check("SQLite error surfaces for 1-shot repair", threw);

  // ---- Captured real-AI snapshot (if present): accuracy + math must match ground truth ----
  const snapPath = path.join(process.cwd(), "src", "data", "preextracted-snapshot.json");
  if (fs.existsSync(snapPath)) {
    console.log("\n-- Real Claude snapshot --");
    const snap = JSON.parse(fs.readFileSync(snapPath, "utf8"));
    const ids = VENDORS.map((v) => v.vendor_id);
    check("Snapshot has all 5 extractions", ids.every((id) => snap.extractions?.[id]?.extraction));
    const sraw = ids.flatMap((id) => toRawLines(id, snap.extractions[id].extraction));
    const acc = scoreExtraction(sraw);
    printAccuracy(acc);
    check("No misread slips past the trust gate", acc.every((a) => a.uncaught_misreads.length === 0));
    const sterms = Object.fromEntries(ids.map((id) => [id, { terms: snap.extractions[id].extraction.terms, footnotes: snap.extractions[id].extraction.footnotes }]));
    const sq = Object.fromEntries(ids.map((id) => [id, snap.extractions[id].quality]));
    const sctx = contextWithTerms(sterms, sq);
    const passed = [...sctx.vendors.values()].filter(isQualifiedVendor).map((v) => v.short_name).sort().join(", ");
    check("Questionnaires read from vendor files: only Ganesh fails", passed === "Bengal, Eastern, Hooghly, Surya", passed);
    const sScen = computeAwardScenarios(buildQuoteLines(sraw, [], sctx), sctx);
    const tScen = computeAwardScenarios(lines, sctx);
    for (const sc of sScen) {
      const t = tScen.find((x) => x.key === sc.key)!;
      check(`Snapshot scenario matches truth: ${sc.label}`, near(sc.net_total_inr, t.net_total_inr, 1), `${lakh(sc.net_total_inr)} vs ${lakh(t.net_total_inr)}`);
    }
    check("Analyst: 7/7 questions answered", (snap.analyst ?? []).filter((a: { ok: boolean }) => a.ok).length === 7);
    snap.accuracy = acc;
    fs.writeFileSync(snapPath, JSON.stringify(snap, null, 2));
  }

  console.log(`\n${failures === 0 ? "ALL CHECKS PASSED" : `${failures} CHECK(S) FAILED`}`);
  process.exit(failures ? 1 : 0);
}
main();

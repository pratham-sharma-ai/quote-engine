// Runs every real AI loop once via the Claude Code CLI and saves the outputs as the
// demo snapshot (src/data/preextracted-snapshot.json). Also scores extraction accuracy.
// Run: npm run capture-snapshot
import fs from "node:fs";
import path from "node:path";
import initSqlJs from "sql.js";
import { VENDOR_FILES } from "../src/data/vendor-files";
import { SKUS, VENDORS } from "../src/data/company-seed";
import { printAccuracy, scoreExtraction } from "../src/lib/score-extraction";
import {
  runAnalystSql,
  runAnalystSynthesis,
  runClarifyDraft,
  runCopilotClarify,
  runCopilotGenerate,
  runExtraction,
  runQuality,
} from "../src/lib/ai/tasks";
import { buildDatabase, runReadOnly } from "../src/lib/db-hydrate";
import { contextWithTerms, toRawLines, type VendorTermsRecord } from "../src/lib/extraction-map";
import { prepareVendorFile } from "../src/lib/file-parsers";
import { buildQuoteLines, computeAwardScenarios, OPEN_STATUSES } from "../src/lib/normalize";
import type { CopilotClarify, Quality } from "../src/lib/ai/schemas";
import type { RawQuoteLine } from "../src/lib/types";

export const STARTER_BRIEF =
  "Need Q1 FY27 corrugated cartons for Plant 1 & Plant 2 (Howrah, ~62/38 split). Festive ramp coming and Rusk breakage was bad last monsoon.";

export const ANALYST_QUESTIONS = [
  "What if each item goes to the cheapest vendor that passed our quality check?",
  "What does our 55% limit per vendor cost us, and what do we still save against last quarter?",
  "Why did Eastern Packwell look cheapest at first, and what changed once we compared like for like?",
  "Which prices are we still not sure about?",
  "What happens to the recommended split if the dollar goes to ₹90 and prices quoted per kilo rise 8%?",
  "Hooghly said “rest same as last year”. Where do they cost more than what we paid last quarter?",
  "Which vendors stayed silent last quarter, and how do their prices compare now?",
];

// --text-only keeps the saved vendor reads and re-runs only the co-pilot, follow-ups and analyst.
const OUT = path.join(process.cwd(), "src", "data", "preextracted-snapshot.json");
// --analyst-only also keeps the saved co-pilot and follow-ups.
const ANALYST_ONLY = process.argv.includes("--analyst-only");
const PREV = ANALYST_ONLY || process.argv.includes("--text-only") ? JSON.parse(fs.readFileSync(OUT, "utf8")) : null;

const t0 = Date.now();
const log = (m: string) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${m}`);

async function main() {
  // ---------------- 1. Extraction: 5 vendors in parallel
  log("Extracting 5 vendor files in parallel…");
  const dir = path.join(process.cwd(), "public", "sample-quotes");
  const extractions = await Promise.all(
    VENDORS.map(async (v) => {
      const old = PREV?.extractions[v.vendor_id];
      if (old) return [v.vendor_id, { ok: true, data: old.extraction, model: old.model, durationMs: old.durationMs, at: old.extracted_at, error: undefined }] as const;
      const file = await prepareVendorFile(path.join(dir, v.sample_file));
      const r = await runExtraction(v.vendor_id, file);
      log(`  ${v.short_name}: ${r.ok ? "ok" : "FAILED " + r.error} (${(r.durationMs / 1000).toFixed(1)}s)`);
      return [v.vendor_id, r] as const;
    }),
  );
  const failed = extractions.filter(([, r]) => !r.ok);
  if (failed.length) throw new Error(`Extraction failed for ${failed.map(([id]) => id).join(", ")}`);

  // Questionnaire replies + certificates (kept from the last run unless missing or --quality is passed).
  const quality: Record<string, Quality> = Object.fromEntries(await Promise.all(VENDORS.map(async (v) => {
    const old = process.argv.includes("--quality") ? undefined : PREV?.extractions[v.vendor_id]?.quality;
    if (old) return [v.vendor_id, old];
    const sent = VENDOR_FILES[v.vendor_id];
    const r = await runQuality(v.vendor_id, await Promise.all([sent.questionnaire, ...sent.docs.map((d) => d.file)].map((f) => prepareVendorFile(path.join(dir, f)))));
    if (!r.ok) throw new Error(`Questionnaire failed for ${v.short_name}: ${r.error}`);
    log(`  ${v.short_name} questionnaire ok (${(r.durationMs / 1000).toFixed(1)}s)`);
    return [v.vendor_id, r.data!];
  })));

  const raw: RawQuoteLine[] = extractions.flatMap(([id, r]) => toRawLines(id, r.data!));
  const terms: Record<string, VendorTermsRecord> = Object.fromEntries(extractions.map(([id, r]) => [id, { terms: r.data!.terms, footnotes: r.data!.footnotes }]));

  // Accuracy vs what each file actually says.
  console.log("\nExtraction accuracy vs ground truth:");
  const accuracy = scoreExtraction(raw);
  printAccuracy(accuracy);
  for (const v of VENDORS) {
    const tm = terms[v.vendor_id].terms;
    console.log(`  ${v.short_name.padEnd(8)} terms: freight=${tm.freight_basis} p2=${tm.plant2_surcharge_inr_per_box} stereo=${tm.stereo_fee_per_sku_inr} rebate=${tm.rebate_pct}%@${tm.rebate_threshold_inr} pay=${tm.payment_days}`);
  }

  const ctx = contextWithTerms(terms, quality);
  for (const v of ctx.vendors.values()) console.log(`  ${v.short_name}: quality ${v.quality_score}/100 ${v.qualification_status}`);
  const lines = buildQuoteLines(raw, [], ctx);
  const scenarios = computeAwardScenarios(lines, ctx);
  console.log("\nScenarios from REAL extraction:");
  for (const s of scenarios) console.log(`  ${s.label.padEnd(52)} net ₹${(s.net_total_inr / 1e5).toFixed(2)}L saves ${s.savings_vs_q4_pct}%`);

  // ---------------- 2. Co-pilot + 3. vendor follow-ups (parallel)
  log("Co-pilot clarify + follow-up drafts…");
  const flaggedFor = (vid: string) =>
    lines.filter((l) => l.vendor_id === vid && OPEN_STATUSES.includes(l.status)).slice(0, 12).map((l) => ({
      sku_id: l.sku_id, product: SKUS.find((s) => s.sku_id === l.sku_id)!.product_name, flags: l.flags,
      raw: l.raw_quoted_value == null ? l.raw_uom : `${l.raw_quoted_value} ${l.raw_uom}`, landed: l.effective_landed_inr,
    }));
  const [clarify, ...drafts] = ANALYST_ONLY ? [{ ok: true as const, data: PREV.copilot.clarify, error: undefined }] : await Promise.all([
    runCopilotClarify(STARTER_BRIEF),
    ...VENDORS.filter((v) => flaggedFor(v.vendor_id).length).map(async (v) => [v.vendor_id, await runClarifyDraft({ vendorId: v.vendor_id, flaggedLines: flaggedFor(v.vendor_id) })] as const),
  ]);
  if (!clarify.ok) throw new Error("Copilot clarify failed: " + clarify.error);
  const answers = (clarify.data as CopilotClarify).questions.map((q) => ({ question: q.question, answer: q.options[0] ?? "Yes" }));
  log("Co-pilot generate…");
  const generate = ANALYST_ONLY ? { ok: true as const, data: PREV.copilot.generate, error: undefined } : await runCopilotGenerate(STARTER_BRIEF, answers);
  if (!generate.ok) throw new Error("Copilot generate failed: " + generate.error);

  // ---------------- 4. Analyst: 7 questions, real SQL on sql.js, 1-shot repair, synthesis
  log("Analyst: generating SQL for 7 questions…");
  const SQL = await initSqlJs({ locateFile: () => path.join(process.cwd(), "node_modules/sql.js/dist/sql-wasm.wasm") });
  const db = buildDatabase(SQL, { lines, approvals: [], audit: [], terms, quality });
  const analyst = await Promise.all(
    ANALYST_QUESTIONS.map(async (question, i) => {
      let gen = await runAnalystSql(question);
      if (!gen.ok) return { question, ok: false, error: gen.error };
      let result;
      let repaired = false;
      try {
        result = runReadOnly(db, gen.data!.sql);
      } catch (e) {
        repaired = true;
        log(`  Q${i + 1}: SQL error, repairing — ${String(e).slice(0, 120)}`);
        gen = await runAnalystSql(question, { sql: gen.data!.sql, error: String(e) });
        if (!gen.ok) return { question, ok: false, error: gen.error };
        try { result = runReadOnly(db, gen.data!.sql); } catch (e2) { return { question, ok: false, error: String(e2), sql: gen.data!.sql }; }
      }
      const syn = await runAnalystSynthesis({ question, sql: gen.data!.sql, columns: result.columns, rows: result.rows, overrideCount: 0 });
      log(`  Q${i + 1}: ${result.rows.length} rows${repaired ? " (repaired)" : ""}, synthesis ${syn.ok ? "ok" : "FAILED"}`);
      return {
        question, ok: syn.ok, sql: gen.data!.sql, approach: gen.data!.approach, chart: gen.data!.chart,
        columns: result.columns, rows: result.rows, exec_ms: result.ms, repaired,
        synthesis: syn.data, error: syn.error, model: syn.model, at: syn.at,
      };
    }),
  );

  // ---------------- Save
  const snapshot = {
    extraction_mode: "cached_real_run",
    captured_at: new Date().toISOString(),
    model_used: extractions[0][1].model,
    note: "Real outputs of Claude (via Claude Code CLI) captured on the presenter's laptop. Math is recomputed live from these raw extractions.",
    extractions: Object.fromEntries(extractions.map(([id, r]) => [id, { extraction: r.data, quality: quality[id], model: r.model, durationMs: r.durationMs, extracted_at: r.at }])),
    copilot: { brief: STARTER_BRIEF, clarify: clarify.data, answers, generate: generate.data },
    clarify_drafts: ANALYST_ONLY ? PREV.clarify_drafts : Object.fromEntries(drafts.map(([id, r]) => [id, r.data ?? null])),
    accuracy,
    analyst,
  };
  fs.writeFileSync(OUT, JSON.stringify(snapshot, null, 2));
  log(`Saved ${OUT} (${(fs.statSync(OUT).size / 1024).toFixed(0)} KB). Analyst ok: ${analyst.filter((a) => a.ok).length}/7`);
  for (const a of analyst) if (!a.ok) console.log(`  FAILED: ${a.question}\n    ${a.error}`);
}
main().catch((e) => { console.error(e); process.exit(1); });

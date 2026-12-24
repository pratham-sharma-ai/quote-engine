// Typed access to the cached REAL claude -p run (captured by scripts/capture-snapshot.ts).
import raw from "@/data/preextracted-snapshot.json";
import type { AnalystSql, AnalystSynthesis, ClarifyDraft, CopilotClarify, CopilotGenerate, Extraction, Quality } from "./ai/schemas";

export const IS_SNAPSHOT_MODE = process.env.NEXT_PUBLIC_DEMO_MODE === "snapshot";
export const SNAPSHOT_MESSAGE = "Snapshot mode — live AI runs on the presenter's laptop";

export interface SnapshotAnalyst {
  question: string;
  ok: boolean;
  sql: string;
  approach: string;
  chart: AnalystSql["chart"];
  columns: string[];
  rows: (string | number | null)[][];
  repaired: boolean;
  synthesis: AnalystSynthesis;
  model: string;
  at: string;
}

export interface Snapshot {
  captured_at: string;
  model_used: string;
  extractions: Record<string, { extraction: Extraction; quality?: Quality; model: string; durationMs: number; extracted_at: string }>;
  copilot: { brief: string; clarify: CopilotClarify; answers: { question: string; answer: string }[]; generate: CopilotGenerate };
  clarify_drafts: Record<string, ClarifyDraft | null>;
  analyst: SnapshotAnalyst[];
  accuracy?: { vendor_id: string; short_name: string; exact: number; total: number; caught_misreads: string[]; uncaught_misreads: string[] }[];
}

export const SNAPSHOT = raw as unknown as Snapshot;

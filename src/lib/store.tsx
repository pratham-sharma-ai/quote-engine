"use client";
// Workspace state for the UI. All numbers are DERIVED from (raw AI extractions + buyer decisions).
// Live mode: state is synced with the server file (.data/workspace.json) so MCP clients
// (Claude, ChatGPT, …) and this UI act on the same event. Snapshot mode: browser-only.
import type { Quality } from "@/lib/ai/schemas";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { IS_SNAPSHOT_MODE, SNAPSHOT } from "./snapshot";
import {
  applyDecision, deriveWorkspace, EMPTY, makeAudit, snapshotState,
  type AnalystEntry, type CopilotState, type Derived, type DraftRecord, type ExtractionRecord, type Persisted, type ReplyRecord,
} from "./workspace";
import type { BuyerAction } from "./types";

export { STARTER_BRIEF } from "./workspace";
export type { AnalystEntry, CopilotState, Derived, DraftRecord, ExtractionRecord, ReplyRecord, Source } from "./workspace";
export const ANALYST_QUESTIONS = SNAPSHOT.analyst.map((a) => a.question);

const STORAGE_KEY = "ca_rfx_state_v2";
const SYNC = !IS_SNAPSHOT_MODE;

export interface RunState { status: "running" | "error"; startedAt: number; error?: string }

interface Store extends Persisted {
  ready: boolean;
  runs: Record<string, RunState | undefined>;
  derived: Derived;
  remoteNote: { by: string; at: number } | null;
  setStage: (n: number) => void;
  setCopilot: (patch: Partial<CopilotState>) => void;
  setRun: (key: string, r: RunState | undefined) => void;
  saveExtraction: (vendorId: string, rec: ExtractionRecord) => void;
  saveDraft: (vendorId: string, rec: DraftRecord) => void;
  saveReply: (vendorId: string, rec: ReplyRecord) => void;
  act: (lines: { sku_id: string; vendor_id: string }[], action: BuyerAction, reason: string, new_value?: number) => void;
  addAnalyst: (e: AnalystEntry) => void;
  logAudit: (entity_type: string, entity_id: string, action: string, details: unknown, actor?: string) => void;
  decideQuality: (vendorId: string, qId: string, d: "accept" | "reject") => void;
  approveAward: (total_inr: number) => void;
  loadSnapshot: () => void;
  reset: () => void;
}

const Ctx = createContext<Store | null>(null);

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<Persisted>(EMPTY);
  const [ready, setReady] = useState(false);
  const [runs, setRuns] = useState<Record<string, RunState | undefined>>({});
  const [remoteNote, setRemoteNote] = useState<{ by: string; at: number } | null>(null);
  const version = useRef(0);
  const skipPush = useRef(false);

  // Load: server file first (live mode), else this browser's copy.
  useEffect(() => {
    (async () => {
      let loaded = false;
      if (SYNC) {
        const r = await fetch("/api/state?since=-1").then((x) => x.json()).catch(() => null);
        if (r?.changed && r.state) { skipPush.current = true; setState({ ...EMPTY, ...r.state }); version.current = r.version; loaded = true; }
      }
      if (!loaded) {
        try { const raw = localStorage.getItem(STORAGE_KEY); if (raw) setState({ ...EMPTY, ...JSON.parse(raw) }); } catch { /* start fresh */ }
      }
      setReady(true);
    })();
  }, []);

  // Save locally always; push to the server in live mode.
  useEffect(() => {
    if (!ready) return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    if (!SYNC) return;
    if (skipPush.current) { skipPush.current = false; return; }
    const t = setTimeout(async () => {
      const r = await fetch("/api/state", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ state }) }).then((x) => x.json()).catch(() => null);
      if (r?.version) version.current = r.version;
    }, 250);
    return () => clearTimeout(t);
  }, [state, ready]);

  // Pick up changes made elsewhere (e.g. a buyer approving lines from Claude via MCP).
  useEffect(() => {
    if (!SYNC || !ready) return;
    const i = setInterval(async () => {
      const r = await fetch(`/api/state?since=${version.current}`).then((x) => x.json()).catch(() => null);
      if (r?.changed && r.state) {
        version.current = r.version;
        skipPush.current = true;
        setState((s) => ({ ...EMPTY, ...r.state, stage: s.stage }));
        if (r.updated_by !== "web-ui") setRemoteNote({ by: r.updated_by, at: Date.now() });
      }
    }, 1500);
    return () => clearInterval(i);
  }, [ready]);

  const derived = useMemo(() => deriveWorkspace(state.extractions, state.approvals, state.qualityDecisions), [state.extractions, state.approvals, state.qualityDecisions]);

  const setStage = useCallback((n: number) => setState((s) => ({ ...s, stage: n })), []);
  const setCopilot = useCallback((patch: Partial<CopilotState>) => setState((s) => ({ ...s, copilot: { ...s.copilot, ...patch } })), []);
  const setRun = useCallback((key: string, r: RunState | undefined) => setRuns((x) => ({ ...x, [key]: r })), []);
  const logAudit = useCallback((t: string, id: string, a: string, d: unknown, actor?: string) => setState((s) => ({ ...s, audit: [makeAudit(t, id, a, d, actor), ...s.audit] })), []);

  const saveExtraction = useCallback((vendorId: string, rec: ExtractionRecord) =>
    setState((s) => ({
      ...s,
      award: undefined,
      extractions: { ...s.extractions, [vendorId]: rec },
      // A fresh read of the vendor's file invalidates earlier buyer decisions on that vendor.
      approvals: s.approvals.filter((a) => a.vendor_id !== vendorId),
      audit: [makeAudit("vendor", vendorId, "EXTRACTED", { model: rec.model, ms: rec.durationMs, lines: rec.extraction.lines.length, source: rec.source }, "Claude (claude -p)"), ...s.audit],
    })), []);

  const saveDraft = useCallback((vendorId: string, rec: DraftRecord) => setState((s) => ({ ...s, drafts: { ...s.drafts, [vendorId]: rec } })), []);
  const saveReply = useCallback((vendorId: string, rec: ReplyRecord) => setState((s) => ({ ...s, replies: { ...s.replies, [vendorId]: rec } })), []);
  const act = useCallback((targets: { sku_id: string; vendor_id: string }[], action: BuyerAction, reason: string, new_value?: number) =>
    setState((s) => ({ ...applyDecision(s, targets, action, reason, new_value), award: undefined })), []);
  const addAnalyst = useCallback((e: AnalystEntry) => setState((s) => ({ ...s, analyst: [...s.analyst, e] })), []);
  const decideQuality = useCallback((vendorId: string, qId: string, d: "accept" | "reject") => setState((s) => ({
    ...s, award: undefined, qualityDecisions: { ...s.qualityDecisions, [`${vendorId}:${qId}`]: d },
    audit: [makeAudit("vendor", vendorId, d === "accept" ? "QUALITY_ACCEPTED" : "QUALITY_REJECTED", { question: qId }), ...s.audit],
  })), []);
  const approveAward = useCallback((total_inr: number) => setState((s) => ({
    ...s, award: { at: new Date().toISOString(), by: "Buyer", total_inr }, audit: [makeAudit("event", "RFX-CA-2027-Q1-COR", "AWARD_APPROVED", { total_inr }), ...s.audit],
  })), []);
  const loadSnapshot = useCallback(() => { setRuns({}); setState(snapshotState()); }, []);
  const reset = useCallback(() => { setRuns({}); setState(EMPTY); }, []);

  const value: Store = { ...state, ready, runs, derived, remoteNote, setStage, setCopilot, setRun, saveExtraction, saveDraft, saveReply, act, addAnalyst, logAudit, decideQuality, approveAward, loadSnapshot, reset };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useWorkspace(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error("useWorkspace outside WorkspaceProvider");
  return s;
}

/** POST JSON or FormData to an API route; never throws. */
export async function callApi<T>(url: string, body: unknown): Promise<{ ok: boolean; data?: T; error?: string; model?: string; durationMs?: number; at?: string; quality?: Quality }> {
  try {
    const res = await fetch(url, body instanceof FormData ? { method: "POST", body } : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    return await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
  } catch (e) {
    return { ok: false, error: String(e) };
  }
}

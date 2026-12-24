"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Database } from "sql.js";
import { Download } from "lucide-react";
import type { AnalystSql, AnalystSynthesis } from "@/lib/ai/schemas";
import { hydrateBrowserDb, runReadOnly, type QueryResult } from "@/lib/browser-sqlite";
import { VENDORS } from "@/data/company-seed";
import { IS_SNAPSHOT_MODE, SNAPSHOT } from "@/lib/snapshot";
import { ANALYST_QUESTIONS, callApi, useWorkspace, type AnalystEntry } from "@/lib/store";
import { columnLabel, shortItem } from "@/lib/format";
import { Citations, CitedText, Elapsed, ErrorNote, cx } from "./ui";
import { ResultChart } from "./ResultChart";
import { ChatInput, Say } from "./Stage1Copilot";

const uid = () => Math.random().toString(36).slice(2, 10);

export function AnalystChat() {
  const { derived, approvals, audit, qualityDecisions, analyst, addAnalyst, runs, setRun } = useWorkspace();
  const dbRef = useRef<Database | null>(null);
  const [version, setVersion] = useState(0);
  const [q, setQ] = useState("");
  const [asking, setAsking] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const run = runs["analyst"];
  const busy = run?.status === "running";
  const decisions = approvals.length + Object.keys(qualityDecisions).length;

  // The analyst always queries exactly what the comparison shows.
  useEffect(() => {
    let cancelled = false;
    hydrateBrowserDb({ lines: derived.lines, approvals, audit, terms: derived.terms, quality: derived.quality, qualityDecisions }).then(({ db }) => {
      if (cancelled) { db.close(); return; }
      dbRef.current?.close();
      dbRef.current = db;
      setVersion((v) => v + 1);
    });
    return () => { cancelled = true; };
  }, [derived, approvals, audit, qualityDecisions]);

  // Bring the newest question to the top of the panel, so its answer reads downwards.
  useEffect(() => {
    const el = box.current?.querySelector<HTMLElement>("[data-last]");
    if (box.current && el) box.current.scrollTop = el.offsetTop - box.current.offsetTop;
  }, [analyst.length, asking]);

  async function ask(question: string) {
    const db = dbRef.current;
    if (!db || busy) return;
    setQ("");
    const saved = SNAPSHOT.analyst.find((a) => a.question === question && a.ok);
    const showSaved = () => saved && addAnalyst({ id: uid(), question, sql: saved.sql, approach: saved.approach, chart: saved.chart, repaired: saved.repaired, synthesis: saved.synthesis, synthesizedWithOverrides: 0, source: "snapshot", at: saved.at });
    if (IS_SNAPSHOT_MODE) { showSaved(); return; }
    setAsking(question);
    const step = (label: string) => setRun("analyst", { status: "running", startedAt: Date.now(), error: label });
    const done = () => { setAsking(null); setRun("analyst", undefined); };
    const fail = (error?: string) => { setAsking(null); if (saved) { setRun("analyst", undefined); showSaved(); } else setRun("analyst", { status: "error", startedAt: 0, error: `“${question}” could not be answered. ${error ?? ""}` }); };
    const history = analyst.slice(-3).map((a) => ({ question: a.question, sql: a.sql, headline: a.synthesis?.headline ?? "" }));

    step("Looking through the quotes");
    let gen = await callApi<AnalystSql>("/api/analyst/sql", { question, history });
    if (!gen.ok || !gen.data) return fail(gen.error);
    let result: QueryResult;
    let repaired = false;
    try { result = runReadOnly(db, gen.data.sql); } catch (e) {
      repaired = true;
      step("Trying another way");
      gen = await callApi<AnalystSql>("/api/analyst/sql", { question, history, lastError: { sql: gen.data.sql, error: String(e) } });
      if (!gen.ok || !gen.data) return fail(gen.error);
      try { result = runReadOnly(dbRef.current ?? db, gen.data.sql); } catch (e2) { return fail(String(e2)); }
    }
    step("Writing the answer");
    const syn = await callApi<AnalystSynthesis>("/api/analyst/synthesize", { question, history, sql: gen.data.sql, columns: result.columns, rows: result.rows.slice(0, 150), overrideCount: decisions });
    addAnalyst({ id: uid(), question, sql: gen.data.sql, approach: gen.data.approach, chart: gen.data.chart, repaired, synthesis: syn.data ?? null, synthesizedWithOverrides: decisions, source: "live", at: new Date().toISOString(), error: syn.ok ? undefined : syn.error });
    done();
  }

  const ideas = ANALYST_QUESTIONS.filter((x) => !analyst.some((a) => a.question === x));
  return (
    <section aria-label="Ask about these quotes" className="flex h-full min-h-0 flex-col">
      <div ref={box} className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto pb-4 pr-2">
        {!analyst.length && !asking && <Say who="ai"><b className="font-semibold">Ask me anything about these quotes.</b><span className="mt-1 block text-slate-500">I look it up in this comparison and show my working.</span></Say>}
        {analyst.map((e, i) => <Answer key={e.id} e={e} last={!asking && i === analyst.length - 1} db={dbRef.current} version={version} stale={e.synthesizedWithOverrides !== decisions} onReask={() => ask(e.question)} />)}
        {asking && <div data-last className="flex flex-col gap-4"><Say who="me">{asking}</Say><Say who="ai"><span className="text-slate-500">{run?.error}… {run && <Elapsed since={run.startedAt} />}</span></Say></div>}
        {run?.status === "error" && <ErrorNote>{run.error}</ErrorNote>}
        {!asking && ideas.length > 0 && (
          <div className="flex flex-col items-start gap-2">
            {ideas.slice(0, analyst.length ? 2 : 4).map((x) => <button key={x} onClick={() => ask(x)} className="rounded-xl border border-slate-200 px-3.5 py-2 text-left text-sm text-slate-600 hover:border-slate-900 hover:text-slate-900">{x}</button>)}
          </div>
        )}
        {asking && <div className="min-h-[40vh] shrink-0" />}
      </div>
      <ChatInput label="Your question" value={q} onChange={setQ} onSend={() => ask(q.trim())} busy={busy} placeholder={analyst.length ? "Ask a follow-up" : "What if we drop Eastern?"} />
    </section>
  );
}

const SHORT_VENDOR = new Map(VENDORS.map((v) => [v.vendor_name, v.short_name]));
const cell = (v: unknown) => (typeof v === "number" ? (Number.isInteger(v) || Math.abs(v) >= 1000 ? Math.round(v).toLocaleString("en-IN") : v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })) : String(v ?? "—"));

function Answer({ e, last, db, version, stale, onReask }: { e: AnalystEntry; last: boolean; db: Database | null; version: number; stale: boolean; onReask: () => void }) {
  const [working, setWorking] = useState(false);
  const result = useMemo(() => {
    if (!db) return null;
    try { return runReadOnly(db, e.sql); } catch (err) { return { error: String(err) }; }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, version, e.sql]);
  const ok = result && !("error" in result) ? result : null;
  const s = e.synthesis;
  // The table in the chat drops IDs and columns that repeat one value; the download keeps everything.
  const cols = useMemo(() => {
    if (!ok || ok.rows.length < 2) return [];
    return ok.columns.map((_, i) => i).filter((i) => !/_id$|_key$|short/.test(ok.columns[i]) && new Set(ok.rows.map((r) => r[i])).size > 1).slice(0, 4);
  }, [ok]);

  function csv() {
    if (!ok) return;
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\uFEFF" + [ok.columns, ...ok.rows].map((r) => r.map(esc).join(",")).join("\n")], { type: "text/csv" }));
    a.download = "answer.csv";
    a.click();
  }

  return (
    <article data-last={last || undefined} className="flex flex-col gap-4">
      <Say who="me">{e.question}</Say>
      <div className="space-y-3 text-[15px] leading-relaxed text-slate-700">
        {s ? <><h3 className="text-lg font-semibold leading-snug tracking-tight text-slate-900"><CitedText text={s.headline} /></h3><p><CitedText text={s.answer} /></p></>
          : <ErrorNote>The words could not be written{e.error ? `: ${e.error}` : ""}. The table is below.</ErrorNote>}
        {ok && <ResultChart chart={e.chart} columns={ok.columns} rows={ok.rows} />}
        {ok && cols.length > 1 && (
          <div className="max-h-60 overflow-auto rounded-lg border border-slate-200">
            <table className="w-full text-[13px] leading-snug">
              <thead className="sticky top-0 bg-white"><tr>{cols.map((i) => <th key={i} className={cx("border-b border-slate-200 px-2.5 py-2 align-bottom font-medium text-slate-500", typeof ok.rows[0][i] === "number" ? "text-right" : "text-left")}>{columnLabel(ok.columns[i])}</th>)}</tr></thead>
              <tbody>{ok.rows.slice(0, 100).map((r, k) => <tr key={k} className="border-b border-slate-100 last:border-0">{cols.map((i) => <td key={i} className={cx("px-2.5 py-1.5", i === cols[0] && "min-w-28", typeof r[i] === "number" && "tabular text-right")}>{SHORT_VENDOR.get(String(r[i])) ?? shortItem(cell(r[i]))}</td>)}</tr>)}</tbody>
            </table>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-slate-500">
          <button onClick={() => setWorking((w) => !w)} aria-expanded={working} className="hover:text-slate-900 hover:underline">{working ? "Hide working" : "Show working"}</button>
          {ok && <button onClick={csv} className="flex items-center gap-1 hover:text-slate-900 hover:underline"><Download className="h-3.5 w-3.5" />Excel</button>}
          {stale && !IS_SNAPSHOT_MODE && <button onClick={onReask} className="text-amber-700 hover:underline">You changed something since. Ask again</button>}
          {e.source === "snapshot" && <span>Saved answer</span>}
        </div>
        {working && (
          <div className="space-y-3 rounded-lg bg-slate-50 p-4 text-sm">
            {s && <p><CitedText text={s.why} /> <Citations ids={s.citations} /></p>}
            {!!s?.caveats.length && <ul className="list-disc space-y-1 pl-4 text-slate-500">{s.caveats.map((c, i) => <li key={i}><CitedText text={c} /></li>)}</ul>}
            <p className="text-slate-500">{e.approach}</p>
            <pre className="max-h-48 overflow-auto whitespace-pre-wrap text-xs text-slate-900">{e.sql}</pre>
            {result && "error" in result && <ErrorNote>{result.error}</ErrorNote>}
          </div>
        )}
      </div>
    </article>
  );
}

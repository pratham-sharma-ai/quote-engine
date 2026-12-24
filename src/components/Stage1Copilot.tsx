"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowUp } from "lucide-react";
import { SKUS, VENDOR_BY_ID } from "@/data/company-seed";
import type { CopilotClarify, CopilotGenerate, CopilotRevise } from "@/lib/ai/schemas";
import { rate } from "@/lib/format";
import { IS_SNAPSHOT_MODE, SNAPSHOT_MESSAGE } from "@/lib/snapshot";
import { callApi, useWorkspace } from "@/lib/store";
import { DEFAULT_QUESTIONNAIRE } from "@/lib/workspace";
import { Citations, CitedText, Elapsed, ErrorNote, cx } from "./ui";
import { NextButton } from "./Shell";

export function Say({ who, children }: { who: "me" | "ai"; children: ReactNode }) {
  return who === "me"
    ? <div className="ml-10 w-fit max-w-full self-end rounded-2xl rounded-br-md bg-indigo-600 px-4 py-2.5 text-[15px] leading-relaxed text-white">{children}</div>
    : <div className="text-[15px] leading-relaxed text-slate-900">{children}</div>;
}

export function ChatInput({ value, onChange, onSend, placeholder, busy, label }: { value: string; onChange: (s: string) => void; onSend: () => void; placeholder: string; busy?: boolean; label: string }) {
  const off = busy || IS_SNAPSHOT_MODE;
  return (
    <form className="relative shrink-0" onSubmit={(e) => { e.preventDefault(); if (value.trim() && !off) onSend(); }}>
      <textarea rows={2} aria-label={label} value={value} disabled={IS_SNAPSHOT_MODE} onChange={(e) => onChange(e.target.value)} placeholder={IS_SNAPSHOT_MODE ? SNAPSHOT_MESSAGE : placeholder}
        onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); if (value.trim() && !off) onSend(); } }}
        className="block w-full resize-none rounded-xl border border-slate-300 bg-white py-3 pl-4 pr-14 text-[15px] focus:border-slate-900 focus:outline-none disabled:bg-slate-50" />
      <button type="submit" aria-label="Send" disabled={!value.trim() || off} className="absolute bottom-2.5 right-2.5 flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600 text-white disabled:opacity-25"><ArrowUp className="h-4.5 w-4.5" /></button>
    </form>
  );
}

export function Stage1Copilot() {
  const { copilot, setCopilot, runs, setRun, logAudit, loadSnapshot } = useWorkspace();
  const [text, setText] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const run = runs["copilot"];
  const busy = run?.status === "running";
  const g = copilot.generate;
  const questions = copilot.clarify?.questions ?? [];
  const next = questions.find((q) => copilot.answers[q.id] == null);
  const chat = copilot.chat ?? [];
  const questionnaire = copilot.questionnaire ?? DEFAULT_QUESTIONNAIRE;
  const started = !!copilot.clarify || busy;
  const answered = Object.keys(copilot.answers).length;

  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [answered, chat.length, busy, g]);

  const start = (label: string) => setRun("copilot", { status: "running", startedAt: Date.now(), error: label });
  const fail = (error?: string) => setRun("copilot", { status: "error", startedAt: 0, error });

  async function begin() {
    start("Reading your buying rules and last quarter's order");
    const r = await callApi<CopilotClarify>("/api/copilot", { mode: "clarify", brief: copilot.brief });
    if (!r.ok || !r.data) return fail(r.error);
    setRun("copilot", undefined);
    setCopilot({ clarify: r.data, answers: {}, generate: undefined, chat: [], questionnaire: undefined, lines: undefined, source: "live" });
    logAudit("copilot", "clarify", "AI_QUESTIONS", { n: r.data.questions.length, ms: r.durationMs }, "Claude (claude -p)");
  }

  async function draft(byId: Record<string, string>) {
    start("Writing the RFx");
    const r = await callApi<CopilotGenerate>("/api/copilot", { mode: "generate", brief: copilot.brief, answers: questions.map((q) => ({ question: q.question, answer: byId[q.id] ?? "" })) });
    if (!r.ok || !r.data) return fail(r.error);
    setRun("copilot", undefined);
    setCopilot({ generate: r.data, source: "live" });
    logAudit("copilot", "generate", "RFX_DRAFTED", { sections: r.data.sections.length, ms: r.durationMs }, "Claude (claude -p)");
  }

  async function revise(message: string) {
    if (!g) return;
    const talk = [...chat, { from: "buyer" as const, text: message }];
    setCopilot({ chat: talk });
    start("Updating the RFx");
    const r = await callApi<CopilotRevise>("/api/copilot", { mode: "revise", revise: { message, scope: g.scope_summary, clauses: g.commercial_clauses.map((c) => c.clause), questionnaire, chat: chat.map((c) => `${c.from}: ${c.text}`) } });
    if (!r.ok || !r.data) return fail(r.error);
    const d = r.data;
    setRun("copilot", undefined);
    const lines = { ...copilot.lines };
    for (const c of d.line_changes) lines[c.sku_id] = { ...lines[c.sku_id], ...(c.quarterly_qty != null ? { qty: c.quarterly_qty } : {}), removed: c.remove };
    let n = Math.max(0, ...questionnaire.map((q) => Number(q.q_id.slice(1)) || 0));
    setCopilot({
      chat: [...talk, { from: "ai", text: d.reply }],
      generate: { ...g, scope_summary: d.scope_summary ?? g.scope_summary, commercial_clauses: d.commercial_clauses ?? g.commercial_clauses },
      questionnaire: [...questionnaire.filter((q) => !d.questionnaire_remove.includes(q.q_id)), ...d.questionnaire_add.map((q) => ({ q_id: `Q${++n}`, ...q }))],
      lines,
    });
    logAudit("copilot", "revise", "RFX_CHANGED", { asked: message, reply: d.reply }, "Claude (claude -p)");
  }

  function answer(value: string) {
    if (!next) return;
    const answers = { ...copilot.answers, [next.id]: value };
    setCopilot({ answers });
    if (questions.every((q) => answers[q.id] != null)) draft(answers);
  }
  function send() {
    const t = text.trim();
    setText("");
    if (g) revise(t); else if (next) answer(t);
  }

  if (!started && !g) {
    return (
      <div className="mx-auto max-w-2xl pt-10">
        <h1 className="text-3xl font-semibold tracking-tight text-slate-900">What do you need to buy?</h1>
        <p className="mb-6 mt-2 text-lg text-slate-500">Tell the co-pilot in your own words. It writes the RFx with you.</p>
        <ChatInput label="What do you need to buy?" value={copilot.brief} onChange={(brief) => setCopilot({ brief })} onSend={begin} placeholder="30 carton types for both Howrah plants, next quarter…" />
        {run?.status === "error" && <div className="mt-3"><ErrorNote>{run.error}</ErrorNote></div>}
        <button onClick={loadSnapshot} className="mt-6 text-sm text-slate-500 underline-offset-4 hover:text-slate-900 hover:underline">Load demo</button>
      </div>
    );
  }

  return (
    <div className="grid h-[calc(100vh-130px)] min-h-[520px] grid-cols-[minmax(0,5fr)_minmax(0,7fr)] gap-8">
      <section aria-label="Co-pilot chat" className="flex min-h-0 flex-col">
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pb-4 pr-2">
          <Say who="me">{copilot.brief}</Say>
          {copilot.clarify && <Say who="ai"><CitedText text={copilot.clarify.understanding} /></Say>}
          {questions.map((q) => {
            const a = copilot.answers[q.id];
            if (a == null && q !== next) return null;
            return (
              <div key={q.id} className="flex flex-col gap-3">
                <Say who="ai"><b className="font-medium"><CitedText text={q.question} /></b>{a == null && <span className="mt-1 block text-sm text-slate-500"><CitedText text={q.why_it_matters} /> <Citations ids={q.citations.slice(0, 1)} /></span>}</Say>
                {a != null ? <Say who="me">{a}</Say> : (
                  <div className="flex flex-col items-start gap-2">
                    {q.options.map((o, i) => <button key={o} disabled={busy} onClick={() => answer(o)} className="rounded-xl border border-slate-300 px-4 py-2 text-left text-[15px] hover:border-slate-900">{o}{i === 0 && <span className="ml-2 text-sm text-slate-400">suggested</span>}</button>)}
                  </div>
                )}
              </div>
            );
          })}
          {g && <Say who="ai">The RFx is ready. Tell me anything you want to change, or send it to the vendors.</Say>}
          {chat.map((c, i) => <Say key={i} who={c.from === "buyer" ? "me" : "ai"}><CitedText text={c.text} /></Say>)}
          {busy && <Say who="ai"><span className="text-slate-500">{run!.error}… <Elapsed since={run!.startedAt} /></span></Say>}
          {run?.status === "error" && <ErrorNote>{run.error}</ErrorNote>}
          {!g && !next && !busy && <button onClick={() => draft(copilot.answers)} className="self-start text-sm underline underline-offset-4">Write the RFx</button>}
          <div ref={end} />
        </div>
        <ChatInput label="Message to the co-pilot" value={text} onChange={setText} onSend={send} busy={busy || (!g && !next)} placeholder={g ? "Make payment 60 days. Ask about recycled board." : "Or answer in your own words"} />
      </section>

      <section aria-label="RFx" className="flex min-h-0 flex-col rounded-xl border border-slate-200">
        <header className="flex shrink-0 items-center justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <h1 className="text-lg font-semibold tracking-tight text-slate-900">{g?.title ?? "Your RFx"}</h1>
          {g && <NextButton next={2} label="Send to vendors" />}
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-6">
          <Part title="Scope">{g && <p><CitedText text={g.scope_summary} /></p>}</Part>
          <Part title="Line items" count={g ? SKUS.filter((s) => !copilot.lines?.[s.sku_id]?.removed).length : undefined}>{g && (
            <table className="w-full">
              <thead><tr className="text-left text-sm text-slate-500"><th className="pb-1 font-normal">Item</th><th className="font-normal">Board</th><th className="text-right font-normal">Boxes</th><th className="text-right font-normal">Last price <span className="text-slate-400">(only you see this)</span></th></tr></thead>
              <tbody>{SKUS.map((s) => {
                const edit = copilot.lines?.[s.sku_id];
                return (
                  <tr key={s.sku_id} className={cx("border-t border-slate-100", edit?.removed && "text-slate-400 line-through")}>
                    <td className="py-1.5" title={s.product_name}>{s.product_name.split(" (")[0]}</td><td className={cx(s.q4_spec_bf !== s.required_bf && "font-medium")} title={s.q4_spec_bf !== s.required_bf ? `Stronger than last quarter (was BF-${s.q4_spec_bf})` : undefined}>{s.ply}-ply BF-{s.required_bf}</td>
                    <td className={cx("tabular text-right", edit?.qty != null && "bg-emerald-50 font-medium")}>{(edit?.qty ?? s.quarterly_qty).toLocaleString("en-IN")}</td><td className="tabular text-right">{rate(s.q4_baseline_inr)}</td>
                  </tr>
                );
              })}</tbody>
            </table>
          )}</Part>
          <Part title="Questionnaire" count={g ? questionnaire.length : undefined}>{g && (
            <ol className="list-decimal space-y-1.5 pl-5">{questionnaire.map((q) => <li key={q.q_id}>{q.question}{q.must_pass && <span className="ml-2 text-sm font-medium text-red-700">Must pass</span>}</li>)}</ol>
          )}</Part>
          <Part title="Terms" count={g?.commercial_clauses.length}>{g && (
            <ul className="list-disc space-y-1.5 pl-5">{g.commercial_clauses.map((c, i) => <li key={i}><CitedText text={c.clause} /> <Citations ids={c.citations} /></li>)}</ul>
          )}</Part>
          {g && <Part title="Going to" count={g.vendor_invites.length}><ul className="space-y-1.5">{g.vendor_invites.map((v) => <li key={v.vendor_id} className="flex justify-between gap-4"><span>{VENDOR_BY_ID.get(v.vendor_id)?.vendor_name ?? v.vendor_id}</span><span className="text-right text-slate-500">{v.channel}</span></li>)}</ul></Part>}
        </div>
      </section>
    </div>
  );
}

function Part({ title, count, children }: { title: string; count?: number; children: ReactNode }) {
  return (
    <div className="border-b border-slate-100 py-5 last:border-0">
      <h2 className={cx("text-[15px] font-semibold", children ? "text-slate-900" : "text-slate-300")}>{title}{count != null && <span className="ml-2 font-normal text-slate-400">{count}</span>}</h2>
      {children && <div className="mt-2 text-[15px] leading-relaxed text-slate-700">{children}</div>}
    </div>
  );
}

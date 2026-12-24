"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Plus } from "lucide-react";
import { Composer, Drawer, Problem, cx, form, link, post } from "@/engine/ui";
import type { View } from "@/pipeline/types";
import { Engine } from "./Engine";
import { SideBySide } from "./SideBySide";

const API = "/api/engine";
export default function Home() {
  const [v, setV] = useState<View | null>(null), [tab, setTab] = useState(""), [panel, setPanel] = useState<"add" | "list" | null>(null), [error, setError] = useState("");
  const pick = useRef<HTMLInputElement>(null);
  const load = useCallback(async () => { try { const r = await fetch(API); if (r.ok) setV(await r.json()); } catch { /* try again on the next tick */ } }, []);
  const busy = !v || !!v.list_busy || v.runs.some((r) => !r.error && Object.values(r.steps).some((s) => s.state === "run") || (r.steps.read.state === "done" && r.steps.match.state !== "done" && !r.error));
  useEffect(() => { void load(); const t = setInterval(load, busy ? 900 : 5000); return () => clearInterval(t); }, [load, busy]);
  const act = useCallback(async (body: object) => { setError(""); try { await post(API, body); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } await load(); }, [load]);
  if (!v) return <p className="p-8 text-slate-500">Loading…</p>;

  const run = v.runs.find((r) => r.id === tab) ?? (tab === "all" ? null : v.runs[0] ?? null), waiting = v.runs.filter((r) => r.steps.read.state === "wait");
  const tabCls = (on: boolean) => cx("flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-1 pb-2.5 pt-1 text-[15px]", on ? "border-slate-900 font-medium" : "border-transparent text-slate-500 hover:text-slate-900");
  return (
    <div className="flex h-screen flex-col">
      <header className="shrink-0 border-b border-slate-200 px-6 pt-4">
        <div className="flex items-baseline justify-between gap-6">
          <h1 className="text-xl font-semibold">All quotes</h1>
          <Link href="/" className={`ml-auto text-[15px] text-slate-500 ${link}`}>RFx and checks</Link><Link href="/photo" className={`text-[15px] text-slate-500 ${link}`}>One photo, step by step</Link><button onClick={() => setPanel("list")} className={`text-[15px] text-slate-500 ${link}`}>{v.list_busy ? "Reading your list…" : `Your list: ${v.items.length} items`}</button>
        </div>
        <nav className="mt-3 flex items-center gap-6 overflow-x-auto">
          {v.runs.map((r) => <button key={r.id} onClick={() => setTab(r.id)} className={tabCls(run?.id === r.id)}>{r.label.split(" ").slice(0, 2).join(" ")}{r.steps.match.state === "done" && <Check className="h-4 w-4 text-emerald-600" aria-label="done" />}</button>)}
          <button onClick={() => setPanel("add")} className={tabCls(false)}><Plus className="h-4 w-4" />Add a quote</button>
          <span className="grow" />
          {waiting.length > 1 && <button onClick={() => act({ do: "run_all" })} className={tabCls(false)}>Run all {waiting.length}</button>}
          <button onClick={() => setTab("all")} className={tabCls(tab === "all")}>Side by side</button>
        </nav>
      </header>
      {(error || v.list_error) && <div className="px-6 pt-3"><Problem>{error || v.list_error}</Problem></div>}
      {tab === "all" ? <SideBySide v={v} open={setTab} /> : run ? <Engine key={run.id} v={v} run={run} act={act} /> : <p className="p-8 text-slate-500">Add a quote to start.</p>}

      {panel === "add" && <Drawer title="Add a quote" onClose={() => setPanel(null)}>
        <p className="mb-4 text-slate-600">Any vendor, any format: Excel, Word, PDF, a photo, or a message pasted here.</p>
        <Composer label="Quote" rows={8} placeholder={"Paste a WhatsApp message or email…"} send="Run the engine" onSend={async (text, files) => {
          let last = ""; for (const f of files) last = (await post(API, form("", [f]))).id; if (text) last = (await post(API, form(text, []))).id;
          await load(); setTab(last); setPanel(null);
        }} />
      </Drawer>}
      {panel === "list" && <Drawer title="Your item list" onClose={() => setPanel(null)}>
        <p className="mb-4 text-slate-600">The engine matches every quote to this list. Use your own Excel or CSV and all quotes are matched again. They do not need to be read again.</p>
        <button onClick={() => pick.current?.click()} className={link}>Use my own list</button>
        <input ref={pick} type="file" hidden accept=".xlsx,.xls,.csv" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; setPanel(null); await act(form("", [f], { kind: "list" })); }} />
        <ul className="mt-5 divide-y divide-slate-200 border-y border-slate-200">{v.items.map((i) => <li key={i.code} className="py-2.5"><p>{i.name}</p><p className="text-sm text-slate-500">{i.code}{i.qty != null && ` · ${i.qty.toLocaleString("en-IN")} ${i.unit}`}{i.last_price != null && ` · last price ${i.last_price}`}</p></li>)}</ul>
        <button onClick={() => { setPanel(null); setTab(""); void act({ do: "reset" }); }} className={`mt-6 text-slate-500 ${link}`}>Clear everything and start over</button>
      </Drawer>}
    </div>
  );
}

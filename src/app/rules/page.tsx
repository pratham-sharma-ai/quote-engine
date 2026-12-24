"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Problem, btn, btn2, cx, link, post } from "@/engine/ui";
import type { Cell, Checks, Told } from "@/checks/types";
import type { Run } from "@/pipeline/types";
import { Argument } from "./Argument";
import { Request } from "./Request";
import { Results } from "./Results";
import { Vendor } from "./Vendor";

export interface Result { rule: string; ms: number; error: string | null; told: Told | null; rows: { subject: string; name: string; result: string; asked: Cell; offered: Cell; quote: string }[] }
export interface CView extends Omit<Checks, "told"> { ddl: string; item_count: number; vendors: { id: string; label: string }[]; vendor: string | null; run: Run | null; data: Record<string, Record<string, Cell>[]> | null; results: Result[] }
export type Act = (body: object) => Promise<void>;
const STEPS = [
  { t: "RFx into a database", s: "AI finds the rules in your RFx. Code puts the items and numbers into tables." },
  { t: "Three AIs argue over each check", s: "Claude writes the SQL. Gemini and ChatGPT try to break it. Code runs every test and decides who is right." },
  { t: "Vendor's quote into the database", s: "The quote is read, proven and matched. Then it goes into the same database." },
  { t: "Code runs the checks", s: "The checks you approved run on this vendor, the same way for everyone. AI only puts the result in words." },
];

export default function Home() {
  const [v, setV] = useState<CView | null>(null), [at, setAt] = useState(0), [vendor, setVendor] = useState(""), [error, setError] = useState("");
  const load = useCallback(async () => { try { const r = await fetch(`/api/checks?vendor=${vendor}`); if (r.ok) setV(await r.json()); } catch { /* next tick */ } }, [vendor]);
  const busy = !!v && (!!v.reading || v.rules.some((r) => r.status === "working") || (at === 3 && v.results.some((r) => !r.told && !r.error)));
  useEffect(() => { void load(); const i = setInterval(load, busy ? 1000 : 5000); return () => clearInterval(i); }, [load, busy]);
  const act: Act = async (body) => { setError(""); try { await post("/api/checks", body); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } await load(); };
  if (!v) return <p className="p-8 text-slate-500">Loading…</p>;
  const locked = v.rules.filter((r) => r.status === "locked").length, can = [true, v.rules.length > 0, v.rules.length > 0, locked > 0];
  return (
    <div className="flex h-screen flex-col">
      <header className="shrink-0 border-b border-slate-200 px-6 pt-3">
        <div className="flex items-center justify-between gap-6"><h1 className="text-xl font-semibold">From RFx to checked quote</h1><div className="flex gap-5 text-[15px] text-slate-500"><Link href="/photo" className={link}>One photo, step by step</Link><Link href="/table" className={link}>All quotes</Link></div></div>
        <nav aria-label="Steps" className="mt-2 flex gap-7">{STEPS.map((s, i) => <button key={s.t} disabled={!can[i]} aria-current={i === at ? "step" : undefined} onClick={() => setAt(i)} className={cx("border-b-2 pb-2.5 pt-1 text-[15px] disabled:text-slate-300", i === at ? "border-slate-900 font-medium" : "border-transparent text-slate-500 hover:text-slate-900")}>{i + 1}. {s.t}</button>)}</nav>
      </header>
      <div className="flex shrink-0 items-center justify-between gap-6 border-b border-slate-200 px-6 py-3">
        <p className="text-[15px] text-slate-600">{STEPS[at].s}</p>
        <div className="flex shrink-0 items-center gap-2">
          {at >= 2 && <select aria-label="Vendor" value={v.vendor ?? ""} onChange={(e) => setVendor(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-[15px]">{v.vendors.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select>}
          {at === 0 && <button disabled={busy} className={v.rules.length ? btn2 : btn} onClick={() => act({ do: "start" })}>{v.reading ? "Reading the RFx…" : v.rules.length ? "Start over" : "Turn it into checks"}</button>}
          {at < 3 && v.rules.length > 0 && <button className={btn} disabled={!can[at + 1]} onClick={() => setAt(at + 1)}>Next</button>}
        </div>
      </div>
      {(error || v.error) && <div className="px-6 pt-3"><Problem>{error || v.error}</Problem></div>}
      {at === 0 ? <Request v={v} act={act} busy={busy} /> : at === 1 ? <Argument v={v} act={act} /> : at === 2 ? <Vendor key={v.vendor} v={v} /> : <Results key={v.vendor} v={v} />}
    </div>
  );
}

"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Check, Loader2, TriangleAlert } from "lucide-react";
import { Problem, btn, btn2, cx, link, post } from "@/engine/ui";
import type { CodeRef, Line, TraceStep, View } from "@/pipeline/types";
import { Photo } from "./flow/Photo";
import { Workings } from "./flow/Workings";

const API = "/api/engine";
export interface Trace { steps: TraceStep[]; price: CodeRef; odd: CodeRef }
export interface FlowStep { key: string; who: "AI" | "Code" | "You"; title: string; say: string }
/** The whole flow for a photo, in order. The last three run again whenever you answer. */
const PLAN: FlowStep[] = [
  { key: "open", who: "Code", title: "A photo arrives", say: "Code opens the file. There is no text inside to search, so it goes down the photo path." },
  { key: "ai1", who: "AI", title: "First AI reads it", say: "It copies every price as written and marks where each one is. It is not shown your item list." },
  { key: "ai2", who: "AI", title: "Second AI reads it", say: "A different model reads the same photo at the same time. It never sees the first answer, so it cannot just agree." },
  { key: "compare", who: "Code", title: "Code compares them", say: "Every line must match on price, quantity, unit and currency, and neither AI may be unsure." },
  { key: "cut", who: "Code", title: "Code zooms in", say: "Prices that failed are cut out of the photo and made four times bigger." },
  { key: "ai3", who: "AI", title: "AI looks closer", say: "It sees only the cut-outs. It is not told what the first two read." },
  { key: "decide", who: "Code", title: "Code decides", say: "A price is trusted only if all three looks agree and the last one is sure. If not, it goes to you." },
  { key: "match", who: "AI", title: "AI matches names", say: "Now the AI sees your list for the first time. It says which item each vendor name means, and why." },
  { key: "check", who: "Code", title: "Code checks that", say: "Every number in the vendor's name must also be true of your item. “Marie 250” can only be a 250g item." },
  { key: "price", who: "Code", title: "Code does the sums", say: "Everything becomes one price per box. The AI does no maths." },
  { key: "odd", who: "Code", title: "Code spots odd prices", say: "Each price is compared with what you paid last time. More than 15% away is flagged." },
  { key: "you", who: "You", title: "You settle the rest", say: "Only what the engine could not prove comes to you." },
];

export default function Flow() {
  const [v, setV] = useState<View | null>(null), [t, setT] = useState<Trace | null>(null), [at, setAt] = useState(0), [sel, setSel] = useState<string | null>(null), [error, setError] = useState("");
  const run = v?.runs.find((r) => r.photo), running = !!run && !run.error && (run.steps.read.state === "run" || run.steps.prove.state === "run" || run.steps.match.state === "run" || (run.steps.read.state === "done" && run.steps.match.state !== "done"));
  const load = useCallback(async () => {
    try {
      const a: View = await (await fetch(API)).json(), r = a.runs.find((x) => x.photo);
      if (r) setT(await (await fetch(`${API}/trace/${r.id}`)).json());
      setV(a);
    } catch { /* the next tick tries again */ }
  }, []);
  useEffect(() => { void load(); const i = setInterval(load, running ? 500 : 4000); return () => clearInterval(i); }, [load, running]);
  const act = async (body: object) => { setError(""); try { await post(API, { run: run?.id, ...body }); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } await load(); };
  if (!v || !t) return <p className="p-8 text-slate-500">Loading…</p>;
  if (!run) return <p className="p-8 text-slate-500">There is no photo here. Add one in <Link href="/table" className={link}>All quotes</Link>.</p>;

  const done = run.steps.match.state === "done", of = (k: string) => t.steps.find((s) => s.key === k);
  const plan = PLAN.filter((p) => !(["cut", "ai3", "decide"].includes(p.key) && done && !of(p.key)));
  const state = (p: FlowStep) => of(p.key)?.state ?? (["price", "odd", "you"].includes(p.key) && done ? "done" : "wait");
  const i = Math.min(at, plan.length - 1), cur = plan[i], next = plan[i + 1], calc = v.calc[run.id];
  const left = calc.asks.length + run.lines.filter((l) => l.proof && !l.proof.ok).length + calc.rows.filter((r) => !r.settled && r.flags.some((f) => f.kind === "price")).length;
  const warn = (k: string) => (k === "you" ? left > 0 : (k === "compare" || k === "decide") && ((of(k)?.out as { ok: boolean }[] | null) ?? []).some((x) => !x.ok));
  const secs = (s?: TraceStep) => (s?.ms == null ? "" : s.ms >= 1000 ? `${Math.round(s.ms / 1000)}s` : `${s.ms} ms`);
  const go = (k: number) => { setAt(k); if (plan[k].key === "you") setSel(null); };
  const line: Line | undefined = run.lines.find((l) => l.id === sel);

  return (
    <div className="flex h-screen flex-col">
      <header className="flex shrink-0 items-center justify-between gap-6 border-b border-slate-200 px-6 py-3">
        <h1 className="text-xl font-semibold">One photo, from arrival to price</h1>
        <div className="flex items-center gap-5"><Link href="/" className={`text-[15px] text-slate-500 ${link}`}>RFx and checks</Link><Link href="/table" className={`text-[15px] text-slate-500 ${link}`}>All quotes</Link><button disabled={running} className={btn} onClick={() => { setSel(null); setAt(1); void act({ do: "run" }); }}>{running ? "Running…" : "Run it live"}</button></div>
      </header>
      {(error || run.error) && <div className="px-6 pt-3"><Problem>{error || run.error}</Problem></div>}
      <div className="grid min-h-0 grow grid-cols-[232px_minmax(0,3.3fr)_minmax(0,9fr)]">
        <nav aria-label="Steps" className="overflow-y-auto border-r border-slate-200 py-2">
          <ol>{plan.map((p, k) => { const s = state(p); return (
            <li key={p.key}><button disabled={s === "wait"} aria-current={k === i ? "step" : undefined} onClick={() => go(k)} className={cx("flex w-full gap-3 px-4 py-1.5 text-left text-[15px]", k === i ? "bg-slate-100 font-medium" : "hover:bg-slate-50", s === "wait" && "text-slate-400")}>
              <span className="tabular w-4 shrink-0 text-right text-slate-400">{k + 1}</span>
              <span className="min-w-0 grow">{p.title}<span className="block text-sm font-normal leading-tight text-slate-500">{p.who} {secs(of(p.key))}</span></span>
              {s === "run" ? <Loader2 className="mt-1 h-4 w-4 animate-spin" aria-label="running" /> : s === "failed" || (s === "done" && warn(p.key)) ? <TriangleAlert className="mt-1 h-4 w-4 text-amber-700" aria-label="something to check" /> : s === "done" ? <Check className="mt-1 h-4 w-4 text-emerald-600" aria-label="done" /> : null}
            </button></li>); })}</ol>
        </nav>
        <Photo run={run} line={line} />
        <main className="flex min-h-0 flex-col border-l border-slate-200">
          <div className="flex shrink-0 items-start justify-between gap-6 px-6 pb-3 pt-4">
            <div><h2 className="text-xl font-semibold">{i + 1}. {cur.title}</h2><p className="mt-0.5 max-w-[68ch] text-[15px] text-slate-600">{cur.say}</p></div>
            <div className="flex shrink-0 gap-2">{i > 0 && <button className={btn2} onClick={() => go(i - 1)}>Back</button>}{next && <button className={btn} disabled={state(next) === "wait"} onClick={() => go(i + 1)}>Next</button>}</div>
          </div>
          <Workings key={cur.key} step={cur.key} s={of(cur.key)} t={t} v={v} run={run} sel={sel} pick={setSel} act={act} />
        </main>
      </div>
    </div>
  );
}

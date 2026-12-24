"use client";
import { useState, type ReactNode } from "react";
import { Check, TriangleAlert } from "lucide-react";
import { Problem, Waiting, btn, btn2, cx, link } from "@/engine/ui";
import type { Ask, Calc, Item, Line, Priced, Run, View } from "@/pipeline/types";
import { Source } from "./Source";

type Act = (body: object) => Promise<void>;
const COLS = "grid grid-cols-[minmax(0,1.15fr)_minmax(0,.8fr)_minmax(0,2.5fr)]", PAIR = "grid grid-cols-2";
export const money = (x: number, cur: string) => new Intl.NumberFormat(cur === "INR" ? "en-IN" : "en-US", { style: "currency", currency: cur, minimumFractionDigits: 2 }).format(x);
const open = (p: Priced) => !p.settled && p.flags.length > 0;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function Engine({ v, run, act }: { v: View; run: Run; act: Act }) {
  const [sel, setSel] = useState<string | null>(null), [only, setOnly] = useState(false);
  const calc = v.calc[run.id], s = run.steps, unit = v.items[0]?.unit ?? "item", items = new Map(v.items.map((i) => [i.code, i]));
  const proven = run.lines.filter((l) => l.proof?.ok).length, by = (...b: string[]) => run.lines.filter((l) => l.match?.codes.length && b.includes(l.match.by)).length;
  const todo = calc.rows.filter(open).length + calc.unplaced.length, done = s.match.state === "done", sec = (ms?: number) => (ms == null ? "" : ms < 1000 ? "under 1s" : `${Math.round(ms / 1000)}s`);
  const rowsOf = (l: Line) => calc.rows.filter((r) => r.line_id === l.id);
  const lines = only ? run.lines.filter((l) => rowsOf(l).some(open) || calc.unplaced.includes(l.id)) : run.lines;
  const matched = [by("code") && `${by("code")} by code`, by("ai") && `${by("ai")} by AI`, by("learned") && `${by("learned")} from before`, by("you") && `${by("you")} by you`].filter(Boolean).join(", ");
  return (
    <div className="grid min-h-0 grow grid-cols-[minmax(0,5fr)_minmax(0,11fr)]">
      <Source run={run} at={run.lines.find((l) => l.id === sel)?.proof?.at ?? null} />
      <section aria-label="The engine" className="min-h-0 overflow-y-auto">
        <div className={cx(COLS, "sticky top-0 z-10 border-b border-slate-200 bg-white")}>
          <Step n={1} name="Read" who="AI" what="Copies each price as written. It cannot see your list." step={s.read} busy="Reading" result={`${plural(run.lines.length, "line")} in ${sec(s.read.ms)}`} />
          <Step n={2} name="Prove" who="Code" what={run.photo ? "Compares two AI readers." : "Looks for those words in the file."} step={s.prove} busy="Checking" result={`${proven} of ${run.lines.length} proven`} />
          <div className={PAIR}>
            <Step n={3} name="Match" who="Code, then AI" what="Finds which of your items it is." step={s.match} busy="Matching" result={matched || "Nothing matched"} />
            <Step n={4} name="Calculate" who="Code" what={`Works out one price per ${unit}.`} step={{ state: done ? "done" : "wait" }} busy="" result={<>{plural(calc.rows.filter((r) => r.price != null).length, "price")}{todo > 0 && <button onClick={() => setOnly(!only)} className="ml-2 font-medium text-amber-700 underline underline-offset-4">{only ? "Show all" : `${todo} to check`}</button>}</>} />
          </div>
        </div>
        {run.error && <div className="p-5"><Problem>{run.error}</Problem></div>}
        {(s.read.state === "wait" || run.error) && <div className="flex gap-3 p-6"><button className={btn} onClick={() => act({ do: "run", run: run.id })}>Run the engine</button></div>}
        {done && calc.asks.map((a) => <Question key={`${a.kind}${a.id}`} ask={a} onSave={(value) => act({ do: a.kind, run: run.id, id: a.id, value })} />)}
        <ul>{lines.map((l) => <Row key={l.id} l={l} rows={rowsOf(l)} items={items} v={v} run={run} act={act} on={sel === l.id} pick={() => setSel(l.id)} done={done} only={only} />)}</ul>
        {done && !only && <Rest run={run} calc={calc} items={items} act={act} />}
      </section>
    </div>
  );
}

function Step({ n, name, who, what, step, busy, result }: { n: number; name: string; who: string; what: string; step: { state: string; at?: number }; busy: string; result: ReactNode }) {
  return (
    <div className={cx("px-4 py-3", step.state === "wait" && "text-slate-400")}>
      <h2 className="font-semibold">{n}. {name} <span className={cx("ml-1 text-sm font-normal", step.state !== "wait" && "text-slate-500")}>{who}</span></h2>
      <p className={cx("text-sm leading-snug", step.state !== "wait" && "text-slate-500")}>{what}</p>
      <div className="mt-1 h-5 text-sm">{step.state === "run" ? <Waiting what={busy} since={step.at!} /> : step.state === "done" ? result : null}</div>
    </div>
  );
}

function Row({ l, rows, items, v, run, act, on, pick, done, only }: { l: Line; rows: Priced[]; items: Map<string, Item>; v: View; run: Run; act: Act; on: boolean; pick: () => void; done: boolean; only: boolean }) {
  const [all, setAll] = useState(false), list = only ? rows.filter(open) : rows, shown = all ? list : list.slice(0, 3), m = l.match;
  const others = (m?.codes ?? []).filter((c) => !rows.some((r) => r.code === c));
  const said = l.says === "will_not_quote" ? "Will not quote" : l.says === "same_as_before" ? "Same as before" : `${l.currency !== v.currency && /^[\d.,]/.test(l.price_words) ? `${l.currency} ` : ""}${l.price_words}${l.per_words && !l.price_words.includes(l.per_words) ? ` ${l.per_words}` : ""}`;
  return (
    <li className={cx(COLS, "border-b border-slate-200 text-[15px]", on && "bg-amber-50")}>
      <button onClick={pick} title="Show it in the file" className="flex flex-col items-start px-4 py-3 text-left hover:bg-slate-50">
        <span className="block font-medium">{said}</span><span className="block text-sm text-slate-500">{l.label}</span>{l.crossed_out && <span className="block text-sm text-slate-500">Crossed out: <s>{l.crossed_out}</s></span>}
      </button>
      <div className="px-4 py-3 text-sm">{l.proof && (l.proof.ok ? <span className="flex gap-1.5 text-slate-600"><Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />{l.proof.text}</span> : <Warn>{l.proof.text}</Warn>)}</div>
      <div>
        {shown.map((p) => <div key={p.code} className={cx(PAIR, "border-b border-slate-100 last:border-0")}><Matched l={l} item={items.get(p.code)!} v={v} run={run} act={act} /><Price p={p} item={items.get(p.code)!} cur={v.currency} run={run} act={act} /></div>)}
        {list.length > shown.length && <button className={`px-4 py-2 text-sm text-slate-600 ${link}`} onClick={() => setAll(true)}>Show all {list.length} items this price covers</button>}
        {done && !rows.length && <div className={PAIR}>{others.length ? <p className="px-4 py-3 text-sm text-slate-500">{others.map((c) => items.get(c)?.name).join(", ")}</p> : <Pick l={l} v={v} run={run} act={act} />}<p className="px-4 py-3 text-sm text-slate-500">{l.says === "will_not_quote" ? "No price" : others.length ? "Not used. Another line is more exact." : ""}</p></div>}
        {!done && m && !rows.length && <p className="px-4 py-3">{m.codes.map((c) => items.get(c)?.name).join(", ")}<span className="block text-sm text-slate-500">{m.why}</span></p>}
      </div>
    </li>
  );
}
const Warn = ({ children }: { children: ReactNode }) => <span className="flex gap-1.5 text-sm text-amber-800"><TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-label="Check" /><span>{children}</span></span>;
const WHO = { code: "Code", ai: "AI", you: "You", learned: "Memory" };

function Matched({ l, item, v, run, act }: { l: Line; item: Item; v: View; run: Run; act: Act }) {
  const [edit, setEdit] = useState(false), m = l.match!;
  if (edit) return <Pick l={l} v={v} run={run} act={act} close={() => setEdit(false)} />;
  return <div className="group px-4 py-3"><p>{item.name}</p><p className="text-sm text-slate-500"><span className="font-medium text-slate-700">{WHO[m.by]}:</span> {m.why.charAt(0).toLowerCase() + m.why.slice(1)} {l.covers === "one" && <button onClick={() => setEdit(true)} className={cx("ml-1 focus:opacity-100 group-hover:opacity-100", m.sure ? "opacity-0" : "", link)}>Change</button>}</p></div>;
}
function Pick({ l, v, run, act, close }: { l: Line; v: View; run: Run; act: Act; close?: () => void }) {
  const maybe = l.match?.maybe ?? [], list = [...v.items].sort((a, b) => +maybe.includes(b.code) - +maybe.includes(a.code));
  return <div className="px-4 py-3">{!close && <Warn>{l.match?.why || "No item fits."}</Warn>}<select autoFocus={!!close} aria-label={`Which item is ${l.label}?`} defaultValue="" onChange={async (e) => { await act({ do: "match", run: run.id, line: l.id, code: e.target.value }); close?.(); }} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm"><option value="" disabled>Which item is this?</option>{list.map((i) => <option key={i.code} value={i.code}>{i.name}</option>)}</select>{close && <button onClick={close} className={`mt-1 text-sm text-slate-500 ${link}`}>Cancel</button>}</div>;
}

function Price({ p, item, cur, run, act }: { p: Priced; item: Item; cur: string; run: Run; act: Act }) {
  const [typing, setTyping] = useState(false), [x, setX] = useState(""), asks = open(p);
  return (
    <div className="px-4 py-3">
      <p className="tabular font-semibold">{p.price == null ? "No price yet" : money(p.price, cur)}{p.plus.length > 0 && <span className="ml-1.5 text-sm font-normal text-amber-800">+ {p.plus.join(" + ")}</span>}</p>
      {p.steps.length > 1 || p.price == null || p.settled ? <p className="tabular text-sm text-slate-500">{p.steps.join(" ")}</p> : null}
      {asks && <div className="mt-1.5 space-y-1">{p.flags.map((f, i) => <Warn key={i}>{f.text}</Warn>)}</div>}
      {asks && !typing && <p className="mt-1.5 flex gap-4 text-sm">{p.price != null && <button className={link} onClick={() => act({ do: "ok", run: run.id, code: p.code })}>It is right</button>}<button className={link} onClick={() => setTyping(true)}>Fix the price</button></p>}
      {typing && <form className="mt-2 flex gap-2" onSubmit={async (e) => { e.preventDefault(); await act({ do: "price", run: run.id, code: p.code, value: x }); setTyping(false); }}><input autoFocus required inputMode="decimal" aria-label={`Right price for one ${item.unit}`} placeholder={`Per ${item.unit}`} value={x} onChange={(e) => setX(e.target.value)} className="w-24 rounded-lg border border-slate-300 px-2 py-1.5 text-sm" /><button className="text-sm font-medium">Save</button></form>}
      {p.settled && <p className="text-sm text-slate-500">Checked by you <button className={`ml-1 ${link}`} onClick={() => act({ do: "undo", run: run.id, code: p.code })}>Undo</button></p>}
    </div>
  );
}
function Question({ ask, onSave }: { ask: Ask; onSave: (x: string) => void }) {
  const [x, setX] = useState("");
  return <form onSubmit={(e) => { e.preventDefault(); onSave(x); }} className="flex flex-wrap items-center gap-3 border-b border-amber-200 bg-amber-50 px-4 py-3 text-[15px]"><span className="grow">{ask.text}</span><input required inputMode="decimal" aria-label={ask.text} value={x} onChange={(e) => setX(e.target.value)} className="w-24 rounded-lg border border-slate-300 bg-white px-3 py-1.5" /><span className="text-sm text-slate-600">{ask.unit}</span><button className={btn2}>Save</button></form>;
}
function Rest({ run, calc, items, act }: { run: Run; calc: Calc; items: Map<string, Item>; act: Act }) {
  const names = (c: string[]) => c.map((x) => items.get(x)?.name).join(", ");
  return (
    <dl className="grid grid-cols-[11rem_1fr] gap-x-6 gap-y-3 px-4 py-6 text-[15px] [&_dt]:text-slate-500">
      {calc.missing.length > 0 && <><dt>No price from them ({calc.missing.length})</dt><dd>{names(calc.missing)}</dd></>}
      {run.charges.length > 0 && <><dt>Extra charges</dt><dd>{run.charges.map((c) => <p key={c.id}>{c.label}: “{c.quote}”{c.codes && ` (${plural(c.codes.length, "item")})`}</p>)}</dd></>}
      {run.notes.length > 0 && <><dt>They also said</dt><dd>{run.notes.map((n, i) => <p key={i}>{n}</p>)}</dd></>}
      <dt /><dd className="flex gap-5 text-slate-500"><button className={link} onClick={() => act({ do: "run", run: run.id })}>Run it again</button><button className={link} onClick={() => act({ do: "remove", run: run.id })}>Remove this quote</button></dd>
    </dl>
  );
}

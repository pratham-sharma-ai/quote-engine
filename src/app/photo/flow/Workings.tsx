"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, TriangleAlert } from "lucide-react";
import { Waiting, btn2, cx, link } from "@/engine/ui";
import type { CodeRef, Line, Run, TraceStep, View } from "@/pipeline/types";
import type { Trace } from "../page";

type Act = (body: object) => Promise<void>;
interface P { step: string; s?: TraceStep; t: Trace; v: View; run: Run; sel: string | null; pick: (id: string) => void; act: Act }
const inr = (x: number, cur: string) => new Intl.NumberFormat(cur === "INR" ? "en-IN" : "en-US", { style: "currency", currency: cur, minimumFractionDigits: 2 }).format(x);
const Bad = ({ children }: { children: ReactNode }) => <span className="flex gap-1.5 text-amber-800"><TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-label="Check" /><span>{children}</span></span>;
const Good = ({ children }: { children: ReactNode }) => <span className="flex gap-1.5 text-slate-600"><Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />{children}</span>;

export function Workings(p: P) {
  if (p.step === "you") return <You {...p} />;
  const code = p.s?.code ?? (p.step === "price" ? [p.t.price] : p.step === "odd" ? [p.t.odd] : null);
  return (
    <div className="grid min-h-0 grow grid-cols-2 border-t border-slate-200">
      <section className="min-h-0 overflow-auto border-r border-slate-200" aria-label="What ran">{p.s?.ai ? <Sent ai={p.s.ai} /> : code?.map((c) => <Code key={c.fn} c={c} />)}</section>
      <section className="flex min-h-0 flex-col" aria-label="What came back">{p.s?.ai ? <Answer {...p} s={p.s} /> : <><Head>What came out</Head><div className="min-h-0 grow overflow-auto"><Out {...p} /></div></>}</section>
    </div>
  );
}
const Head = ({ children, right }: { children: ReactNode; right?: ReactNode }) => <div className="sticky top-0 z-10 flex min-h-11 shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white px-5 py-2 text-[15px]"><h3 className="font-medium">{children}</h3><div className="text-sm text-slate-500">{right}</div></div>;
const Mono = ({ children }: { children: ReactNode }) => <pre className="whitespace-pre-wrap break-words px-5 py-3 font-mono text-[12.5px] leading-relaxed">{children}</pre>;

function Code({ c }: { c: CodeRef }) {
  return <><Head right={<a className={link} href={`vscode://file/${c.abs}:${c.line}`}>Open in VS Code</a>}>{c.file.split("/").pop()}, line {c.line}</Head>
    <pre className="px-3 py-3 font-mono text-[12.5px] leading-relaxed"><table><tbody>{c.source.split("\n").map((l, i) => <tr key={i}><td className="w-9 select-none pr-3 text-right align-top text-slate-400">{c.line + i}</td><td className={cx("whitespace-pre-wrap", /^\s*(\/\/|\/\*)/.test(l) && "text-slate-500")}>{l || " "}</td></tr>)}</tbody></table></pre></>;
}
function Sent({ ai }: { ai: NonNullable<TraceStep["ai"]> }) {
  const clean = (x: string) => x.replace(/\\\\/g, "\\").replace(/[A-Z]:\\[^"\n]*\\/g, "");
  return <><Head right={ai.model}>What we sent the AI</Head>
    <p className="px-5 pt-3 text-sm text-slate-500">Its instructions</p><Mono>{ai.system}</Mono>
    <p className="border-t border-slate-200 px-5 pt-3 text-sm text-slate-500">The task</p><Mono>{clean(ai.prompt)}</Mono>
    {ai.tools.length > 0 && <><p className="border-t border-slate-200 px-5 pt-3 text-sm text-slate-500">Files it opened by itself</p><Mono>{ai.tools.map(clean).join("\n")}</Mono></>}</>;
}
function Answer(p: P & { s: TraceStep }) {
  const [raw, setRaw] = useState(false), ai = p.s.ai!, end = useRef<HTMLDivElement>(null), live = p.s.state === "run", show = live || raw;
  useEffect(() => { if (live) end.current?.scrollIntoView({ block: "end" }); }, [live, ai.raw]);
  const tidy = () => { try { return JSON.stringify(JSON.parse(ai.raw), null, 1); } catch { return ai.raw; } };
  return <><Head right={live ? <Waiting what={ai.raw ? "Writing" : ai.tools.length ? "Looking" : "Starting"} since={p.s.at} /> : <button className={link} onClick={() => setRaw(!raw)}>{raw ? "Show as a list" : "Show the raw answer"}</button>}>{live ? "The AI's answer, live" : "What the AI sent back"}</Head>
    <div className="min-h-0 grow overflow-auto">{p.s.error ? <p className="p-5 text-red-800">{p.s.error}</p> : show ? <><Mono>{live ? ai.raw : tidy()}</Mono><div ref={end} /></> : <Out {...p} />}</div>
    {!live && ai.tokensOut != null && <p className="tabular shrink-0 border-t border-slate-200 px-5 py-2 text-sm text-slate-500">{Math.round((p.s.ms ?? 0) / 1000)} seconds. {ai.tokensIn!.toLocaleString("en-IN")} tokens in, {ai.tokensOut.toLocaleString("en-IN")} out. ${ai.usd!.toFixed(2)} at list price.</p>}</>;
}

/** One row per line. Clicking it shows the place in the photo. */
function Rows({ p, head, rows }: { p: P; head: string[]; rows: { id: string; cells: ReactNode[]; bad?: boolean }[] }) {
  const has = new Set(p.run.lines.map((l) => l.id));
  return <table className="tabular w-full text-sm"><thead><tr className="text-left text-slate-500">{head.map((h) => <th key={h} className="border-b border-slate-200 py-2 pr-3 font-normal first:pl-5">{h}</th>)}</tr></thead>
    <tbody>{[...rows].sort((a, b) => +!!b.bad - +!!a.bad).map((r) => <tr key={r.id} onClick={() => has.has(r.id) && p.pick(r.id)} className={cx("cursor-pointer border-b border-slate-100 align-top", r.id === p.sel ? "bg-amber-100" : r.bad ? "bg-amber-50" : "hover:bg-slate-50")}>{r.cells.map((c, i) => <td key={i} className="py-2 pr-3 first:pl-5">{i === 0 ? <button className="text-left">{c}</button> : c}</td>)}</tr>)}</tbody></table>;
}
type Look = { id: string; label: string; first?: string; second?: string; third?: string; ok: boolean; text: string };
function Out(p: P) {
  const { step, s, v, run } = p, out = s?.out, name = (c: string) => v.items.find((i) => i.code === c)?.name ?? c, calc = v.calc[run.id], cur = v.currency;
  if (step === "open") { const o = out as { photo: boolean; width: number; height: number; characters: number }; return o && <dl className="grid grid-cols-[1fr_1fr] gap-y-3 p-5 text-[15px] [&_dt]:text-slate-500"><dt>File</dt><dd>{run.file}</dd><dt>Size</dt><dd>{o.width} × {o.height} pixels</dd><dt>Text inside it</dt><dd>{o.characters} letters</dd><dt>So the engine will</dt><dd>{o.photo ? "treat it as a photo and read it twice" : "read it as text"}</dd></dl>; }
  if (step === "ai1" || step === "ai2") { const o = out as { lines: Line[]; charges: { label: string; quote: string }[] }; return o && <><Rows p={p} head={["Vendor's words", "Price as written", "Not sure about"]} rows={o.lines.map((l, i) => ({ id: step === "ai1" ? `L${i + 1}` : run.lines.find((x) => x.label === l.label)?.id ?? `x${i}`, bad: !!l.doubt, cells: [l.label, <>{l.price_words}{l.per_qty > 1 && <span className="text-slate-500"> for {l.per_qty}</span>}{l.crossed_out && <span className="block text-slate-500">was <s>{l.crossed_out}</s></span>}</>, l.doubt] }))} />{o.charges.map((c, i) => <p key={i} className="px-5 py-3 text-sm">Extra cost found: {c.label}, from “{c.quote}”</p>)}</>; }
  if (step === "compare") { const o = out as Look[]; return o && <Rows p={p} head={["Vendor's words", "First AI", "Second AI", "Result"]} rows={o.map((l) => ({ id: l.id, bad: !l.ok, cells: [l.label, l.first, l.second ?? "–", l.ok ? <Good key="g">Same</Good> : <Bad key="b">{l.text}</Bad>] }))} />; }
  if (step === "cut") return <div className="space-y-5 p-5">{(out as { id: string; label: string; picture: string }[] | undefined)?.map((c) => <figure key={c.id}>{/* eslint-disable @next/next/no-img-element */}<img src={`/api/engine/file/${c.picture}?${s!.at}`} alt={`${c.label}, enlarged`} className="w-full rounded border border-slate-300" /><figcaption className="mt-1 text-sm"><button className={link} onClick={() => p.pick(c.id)}>{c.label}</button></figcaption></figure>)}</div>;
  if (step === "ai3") return <Rows p={p} head={["Line", "It reads", "It could be", "What it sees"]} rows={((out as { pictures: { id: string; price_words: string; sure: boolean; could_be: string[]; why: string }[] })?.pictures ?? []).map((x) => ({ id: x.id, bad: !x.sure, cells: [run.lines.find((l) => l.id === x.id)?.label, x.price_words, x.could_be.join(", "), x.why] }))} />;
  if (step === "decide") return <Rows p={p} head={["Line", "First", "Second", "Closer", "Decision"]} rows={((out as Look[]) ?? []).map((l) => ({ id: l.id, bad: !l.ok, cells: [l.label, l.first, l.second, l.third, l.ok ? <Good key="g">{l.text}</Good> : <Bad key="b">{l.text} Ask the buyer.</Bad>] }))} />;
  if (step === "match") { const o = out as { lines: { id: string; items: number[]; sure: boolean; why: string }[] }; return o && <Rows p={p} head={["Vendor's words", "Your item", "Why"]} rows={o.lines.map((x) => ({ id: x.id, bad: !x.sure, cells: [run.lines.find((l) => l.id === x.id)?.label, x.items.map((n) => v.items[n - 1]?.name).join(", ") || "None", x.why] }))} />; }
  if (step === "check") return <Rows p={p} head={["Vendor's words", "Numbers in it", "Your item", "Result"]} rows={((out as { id: string; label: string; numbers: number[]; item: string; ok: boolean }[]) ?? []).map((c) => ({ id: c.id, bad: !c.ok, cells: [c.label, c.numbers.join(", ") || "None", c.item || "None", c.ok ? <Good key="g">{c.numbers.length ? "Fits" : "Nothing to check"}</Good> : <Bad key="b">Check</Bad>] }))} />;
  if (step === "price") return <Rows p={p} head={["Your item", "The sum", "Price per box"]} rows={calc.rows.map((r) => ({ id: r.line_id, cells: [name(r.code), r.steps.join(" "), <span key="p"><b className="font-semibold">{r.price == null ? "None yet" : inr(r.price, cur)}</b>{r.plus.length > 0 && <span className="block text-amber-800">+ {r.plus.join(", ")}</span>}</span>] }))} />;
  if (step === "odd") return <Rows p={p} head={["Your item", "This quote", "Last time", "Result"]} rows={calc.rows.map((r) => { const last = v.items.find((i) => i.code === r.code)?.last_price, f = r.flags.find((x) => x.kind === "price"); return { id: r.line_id, bad: !!f, cells: [name(r.code), r.price == null ? "None yet" : inr(r.price, cur), last ? inr(last, cur) : "Not known", f ? <Bad key="b">{f.text}</Bad> : <Good key="g">{last && r.price != null ? `${Math.round((r.price / last - 1) * 100)}%` : "–"}</Good>] }; })} />;
  return null;
}

function You({ v, run, act, pick, sel }: P) {
  const calc = v.calc[run.id], lines = run.lines.filter((l) => l.could_be?.length || (l.proof && !l.proof.ok)), left = lines.filter((l) => !l.proof?.ok), freight = run.charges.filter((c) => c.amount == null);
  const odd = calc.rows.filter((r) => !r.settled && r.flags.some((f) => f.kind === "price") && run.lines.find((l) => l.id === r.line_id)?.proof?.ok), open = left.length + calc.asks.length + odd.length;
  const name = (c: string) => v.items.find((i) => i.code === c)?.name ?? c;
  const priced = (l: Line) => calc.rows.find((r) => r.line_id === l.id);
  const ask = [...left.map((l) => `${l.label}: is the rate ${(l.could_be ?? [l.price_words]).join(" or ")}?`), ...calc.asks.map((a) => `${a.text.split(" is extra")[0]}: how much per box?`)];
  return (
    <div className="min-h-0 grow overflow-y-auto border-t border-slate-200">
      <p className="px-6 pt-4 text-[15px]">{open ? `${calc.rows.length - lines.length} of ${calc.rows.length} prices were read and proven without you. ${open} thing${open === 1 ? "" : "s"} left.` : `Done. All ${calc.rows.length} prices are settled.`}</p>
      <ul className="mt-3 divide-y divide-slate-200 border-y border-slate-200">
        {lines.map((l) => { const last = v.items.find((i) => i.code === priced(l)?.code)?.last_price; return (
          <li key={l.id} className={cx("flex flex-wrap items-center gap-x-6 gap-y-3 px-6 py-4", sel === l.id && "bg-amber-50")}>
            <div className="min-w-60 grow"><button onClick={() => pick(l.id)} className="font-medium underline-offset-4 hover:underline">{l.label}</button><p className="text-sm text-slate-600">{l.proof!.text.replace(/\.$/, "")}.{last ? ` Last time you paid ${inr(last, v.currency)}.` : ""}</p></div>
            {!l.proof!.ok && <><div className="flex gap-2">{l.could_be?.map((x) => <button key={x} className={btn2} onClick={() => act({ do: "reading", line: l.id, value: x })}>{x}</button>)}</div><Type label={`Price of ${l.label}`} hint="Other" onSave={(value) => act({ do: "reading", line: l.id, value })} /></>}
          </li>); })}
        {odd.map((r) => <li key={r.code} className="flex items-center gap-6 px-6 py-4"><div className="grow"><p className="font-medium">{name(r.code)}, {r.price != null && inr(r.price, v.currency)}</p><p className="text-sm text-slate-600">{r.flags.find((f) => f.kind === "price")!.text}</p></div><button className={btn2} onClick={() => act({ do: "ok", code: r.code })}>It is right</button></li>)}
        {freight.map((c) => <li key={c.id} className="flex flex-wrap items-center gap-6 px-6 py-4"><div className="grow"><p className="font-medium">{c.label}</p><p className="text-sm text-slate-600">{c.typed != null ? `You added ${inr(c.typed, v.currency)} to every box.` : `They wrote “${c.quote}”, so it is extra, but gave no amount.`}</p></div><Type label={`${c.label} per box`} hint="Per box" onSave={(value) => act({ do: "charge", id: c.id, value })} /></li>)}
      </ul>
      {ask.length > 0 && <section className="px-6 py-5"><h3 className="text-[15px] font-medium">Or ask the vendor</h3><p className="mt-1 max-w-[60ch] whitespace-pre-wrap text-[15px] text-slate-700">{`Thank you for the rate list. Please confirm:\n${ask.map((a, i) => `${i + 1}. ${a}`).join("\n")}`}</p></section>}
      {!open && <p className="px-6 py-5 text-[15px] text-slate-600">Every step after your answer ran again by itself. Open step 10 to see the new sums.</p>}
    </div>
  );
}
function Type({ label, hint, onSave }: { label: string; hint: string; onSave: (v: string) => void }) {
  const [x, setX] = useState("");
  return <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); onSave(x); setX(""); }}><input required inputMode="decimal" aria-label={label} placeholder={hint} value={x} onChange={(e) => setX(e.target.value)} className="w-24 rounded-lg border border-slate-300 px-3 py-2 text-[15px]" /><button className={btn2}>Save</button></form>;
}

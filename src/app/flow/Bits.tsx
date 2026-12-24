"use client";
import { useRef, useState, type ReactNode } from "react";
import { ChevronRight, FileText, LoaderCircle, Plus } from "lucide-react";
import { ACCEPT, cx } from "@/engine/ui";
import { Sql } from "@/app/rules/Bits";
import type { Cell, Doc, Question, Row, Step } from "@/flow/types";

export type Post = (body: object | FormData) => Promise<boolean>;
export type DocView = Omit<Doc, "text" | "open">;
export const rupee = (x: number) => `₹${x.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
export const whole = (x: number) => `₹${Math.round(x).toLocaleString("en-IN")}`;
export const fileUrl = (f: string) => `/api/flow/file/${encodeURIComponent(f)}`;

/** The only way details appear: closed until you open them. */
export function More({ title, right, children, open: first = false }: { title: ReactNode; right?: ReactNode; children: ReactNode; open?: boolean }) {
  const [open, set] = useState(first);
  return <div className="border-t border-slate-200 last:border-b"><button onClick={() => set(!open)} aria-expanded={open} className="flex min-h-12 w-full items-center gap-2 py-2.5 text-left text-[15px]"><ChevronRight className={cx("h-4 w-4 shrink-0 text-slate-400 transition-transform", open && "rotate-90")} aria-hidden /><span className="flex-1">{title}</span><span className="text-sm text-slate-500">{right}</span></button>{open && <div className="pb-5 pl-6">{children}</div>}</div>;
}
export function Drop({ many, title, post, kind, small }: { many?: boolean; title: string; post: Post; kind: string; small?: boolean }) {
  const ref = useRef<HTMLInputElement>(null), [over, setOver] = useState(false), [busy, setBusy] = useState(false);
  const send = async (files: FileList | null) => { if (!files?.length) return; const f = new FormData(); f.set("kind", kind); for (const x of [...files].slice(0, many ? 20 : 1)) f.append("files", x); setBusy(true); await post(f); setBusy(false); if (ref.current) ref.current.value = ""; };
  return <><input ref={ref} type="file" aria-label={title} multiple={many} accept={ACCEPT} className="sr-only" tabIndex={-1} onChange={(e) => void send(e.target.files)} />
    <button disabled={busy} onClick={() => ref.current?.click()} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); void send(e.dataTransfer.files); }}
      className={cx("flex w-full items-center justify-center gap-3 rounded-xl border border-dashed text-[17px]", small ? "py-4" : "py-20", over ? "border-slate-900 bg-slate-50" : "border-slate-300 hover:border-slate-900")}>{busy ? <LoaderCircle className="h-5 w-5 animate-spin" aria-hidden /> : <Plus className="h-5 w-5" aria-hidden />}{busy ? "Uploading" : title}</button></>;
}
const cell = (c: Cell | undefined) => (c == null || c === "" ? <span className="text-slate-300">–</span> : typeof c === "number" ? c.toLocaleString("en-IN", { maximumFractionDigits: 4 }) : c);
export function Table({ rows, cols, names = {} }: { rows: Row[]; cols?: string[]; names?: Record<string, string> }) {
  if (!rows.length) return <p className="py-2 text-sm text-slate-500">Empty</p>;
  const c = cols ?? Object.keys(rows[0]), right = new Set(c.filter((k) => rows.some((r) => typeof r[k] === "number") && k !== "rule_no"));
  return <div className="max-h-[60vh] overflow-auto rounded-lg border border-slate-200"><table className="tabular w-full text-sm"><thead className="sticky top-0 bg-white"><tr>{c.map((k) => <th key={k} className={cx("whitespace-nowrap border-b border-slate-200 px-3 py-2 font-normal text-slate-500", right.has(k) ? "text-right" : "text-left")}>{names[k] ?? k}</th>)}</tr></thead>
    <tbody>{rows.map((r, i) => <tr key={i} className="border-b border-slate-100 last:border-0">{c.map((k) => <td key={k} className={cx("px-3 py-2 align-top", right.has(k) ? "whitespace-nowrap text-right" : "min-w-24 max-w-md")}>{cell(r[k])}</td>)}</tr>)}</tbody></table></div>;
}
function StepRow({ s }: { s: Step }) {
  const [open, set] = useState(false), has = !!(s.sql || s.detail?.length);
  return <li className="border-b border-slate-100 last:border-0"><button disabled={!has} onClick={() => set(!open)} aria-expanded={has ? open : undefined} className="flex w-full items-baseline gap-3 py-2 text-left text-sm"><span className="w-28 shrink-0 font-medium">{s.who}</span><span className={cx("flex-1", s.state === "failed" && "text-red-700")}>{s.say}{s.state === "failed" && ": did not work"}{has && <span className="ml-2 text-slate-500 underline underline-offset-4">{open ? "Hide" : s.sql ? "SQL" : "Details"}</span>}</span><span className="tabular text-slate-400">{s.state === "run" ? <LoaderCircle className="h-4 w-4 animate-spin" aria-label="Working" /> : s.ms != null && s.ms > 500 ? `${(s.ms / 1000).toFixed(0)}s` : ""}</span></button>
    {open && <div className="mb-3 max-h-96 overflow-auto rounded-lg bg-slate-50 p-4 sm:ml-31">{s.sql ? <Sql>{s.sql}</Sql> : <ul className="space-y-1 text-sm">{s.detail!.map((d, i) => <li key={i} className="break-words">{d}</li>)}</ul>}</div>}</li>;
}
export const Steps = ({ d }: { d: DocView }) => <ol>{d.steps.map((s) => <StepRow key={s.at} s={s} />)}</ol>;
export function Reading({ d }: { d: DocView }) {
  const s = [...d.steps].reverse().find((x) => x.state === "run");
  return <span className="inline-flex items-center gap-2 text-slate-500"><LoaderCircle className="h-4 w-4 animate-spin" aria-hidden />{s ? `${s.who}: ${s.say.replace(/^./, (x) => x.toLowerCase())}` : "Waiting"}</span>;
}
/** One question at a time, the one worth the most money first. */
export function Ask({ list, post }: { list: Question[]; post: Post }) {
  const open = list.filter((q) => q.answer == null), done = list.filter((q) => q.answer != null), [skip, setSkip] = useState(0), q = open[skip % Math.max(1, open.length)];
  if (!list.length) return null;
  return <section aria-label="Questions for you">{q && <div className="rounded-xl border border-slate-300 p-6"><p className="text-sm text-slate-500">{q.about} · {open.length} question{open.length > 1 ? "s" : ""} for you</p><One key={q.key} q={q} post={post} />{open.length > 1 && <button className="mt-4 text-sm text-slate-500 underline underline-offset-4" onClick={() => setSkip(skip + 1)}>Show the next one</button>}</div>}
    {done.length > 0 && <div className="mt-4"><More title="Your answers" right={done.length}><ul>{done.map((x) => <li key={x.key} className="border-b border-slate-100 py-3 last:border-0"><details><summary className="cursor-pointer text-sm"><span className="text-slate-500">{x.about}: </span>{x.title} <b className="font-medium">{x.options.find((o) => o.value === x.answer)?.label ?? x.answer}</b></summary><One q={x} post={post} /></details></li>)}</ul></More></div>}</section>;
}
function One({ q, post }: { q: Question; post: Post }) {
  const [text, setText] = useState(""), [busy, setBusy] = useState(false), send = async (value: string) => { setBusy(true); await post({ do: "answer", key: q.key, value }); setBusy(false); };
  return <div><h3 className="mt-1 text-lg font-medium">{q.title}</h3><p className="mt-1 text-[15px] text-slate-600">{q.why}</p>
    {q.source && <p className="mt-3 line-clamp-4 border-l-2 border-slate-300 pl-3 text-[15px]">{q.source}</p>}
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {q.picture && <img src={fileUrl(q.picture)} alt="The unclear price, enlarged" className="mt-3 max-h-32 rounded-lg border border-slate-200" />}
    {q.file && <a href={fileUrl(q.file)} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1.5 text-sm text-slate-600 underline underline-offset-4"><FileText className="h-4 w-4" aria-hidden />Open their file</a>}
    <div className="mt-4 flex flex-wrap gap-2">{q.options.map((o) => <button key={o.value} disabled={busy} onClick={() => void send(o.value)} className={cx("rounded-lg border px-4 py-2 text-left text-[15px] hover:border-slate-900 disabled:opacity-40", q.answer === o.value ? "border-slate-900 bg-slate-100" : "border-slate-300")}>{o.label}</button>)}</div>
    {q.input && <form className="mt-3 flex max-w-md gap-2" onSubmit={(e) => { e.preventDefault(); if (text.trim()) void send(text); }}><input value={text} onChange={(e) => setText(e.target.value)} inputMode={q.input === "number" ? "decimal" : undefined} aria-label={q.input === "number" ? "Type the number" : "Type what you mean"} placeholder={q.input === "number" ? "Or type the number, in ₹" : "Or type what you mean"} className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-[15px]" /><button disabled={busy || !text.trim()} className="rounded-lg border border-slate-300 px-4 text-[15px] hover:border-slate-900 disabled:opacity-40">Save</button></form>}</div>;
}

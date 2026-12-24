"use client";
import { useEffect, useRef, useState } from "react";
import { ResultChart } from "@/components/ResultChart";
import { fmt, type Cell, type Check } from "@/engine/compute";
import type { Answer } from "@/engine/types";
import { Composer, Drawer, Problem, Say, Waiting, btn, btn2, cx, link, money } from "@/engine/ui";
import type { Act, View } from "./page";

type Panel = { kind: "cell"; cell: Cell } | { kind: "quality"; q: string; v: string } | { kind: "checks" | "why" | "award" } | null;
const Dot = () => <span aria-label="Not sure" className="mr-1.5 inline-block h-2 w-2 rounded-full bg-amber-500" />;

export function Compare({ view, act }: { view: View; act: Act }) {
  const { event, comparison: c } = view, { rfx, rules } = event, cur = rules.currency, best = c.recommended;
  const [panel, setPanel] = useState<Panel>(null), [quoted, setQuoted] = useState(false);
  const order = [...c.vendors].sort((a, b) => Number(!!a.failed) - Number(!!b.failed) || (a.total ?? 1e18) - (b.total ?? 1e18));
  const vendor = (id: string) => event.vendors.find((v) => v.id === id)!, short = (id: string) => vendor(id).name.split(/\s+/).slice(0, 2).join(" ");
  const pick = new Map(best?.picks.map((p) => [p.item_id, p.vendor_id]));
  const file = (n: string) => `/api/rfx/${event.id}/file/${encodeURIComponent(n)}`;
  const n = Object.keys(best?.shares ?? {}).length;
  const title = !best ? "No vendor can win yet" : n === 1 ? `Buy from ${vendor(Object.keys(best.shares)[0]).name}` : `Split the order across ${n} vendors`;
  const row = "border-b border-slate-100 align-top";
  return (
    <div className="mx-auto grid h-full max-w-[1480px] grid-cols-[minmax(0,1fr)_380px] gap-7 px-6 py-5">
      <section aria-label="Comparison" className="flex min-h-0 flex-col">
        <div className="mb-4 flex items-end justify-between gap-6">
          <div><h1 className="text-2xl font-semibold tracking-tight">{title}{best?.saving != null && best.saving > 0 && ` and save ${money(best.saving, cur)}`}</h1>
            <p className="mt-1 text-slate-500">{best ? <>{money(best.net, cur)} in total{best.saving_pct != null && `, ${Math.abs(best.saving_pct).toFixed(1)}% ${best.saving_pct >= 0 ? "less" : "more"} than last time`}{best.uncovered > 0 && <span className="text-amber-700">. {best.uncovered} item{best.uncovered > 1 ? "s have" : " has"} no usable quote</span>}. </> : "Every vendor failed a must-pass question or your score limit. "}<button className={link} onClick={() => setPanel({ kind: "why" })}>Why?</button></p></div>
          <div className="flex shrink-0 gap-2">{c.checks.length > 0 && <button onClick={() => setPanel({ kind: "checks" })} className="rounded-lg bg-amber-50 px-4 py-2.5 text-[15px] font-medium text-amber-900"><Dot />{c.checks.length} to check</button>}{best && <button className={btn} onClick={() => setPanel({ kind: "award" })}>{event.award ? "Awarded" : "Award"}</button>}</div>
        </div>
        <div className="min-h-0 flex-1 overflow-auto border-t border-slate-200">
          <table className={cx("w-full text-[15px]", order.length <= 6 && "table-fixed")}>
            <thead className="sticky top-0 z-10 bg-white shadow-[0_1px_0_#1b1b1f]"><tr><th className="w-[24%] py-2.5 text-left align-bottom font-normal text-slate-500">{quoted ? "As each vendor wrote it" : `Price for one, all charges included`}</th>{order.map((s) => <th key={s.vendor_id} className="px-2 py-2.5 text-right align-bottom font-semibold" title={vendor(s.vendor_id).name}>{short(s.vendor_id)}</th>)}</tr></thead>
            <tbody>
              <tr className={cx(row, "font-medium")}><td className="py-2">All {rfx.items.length} items</td>{order.map((s) => <td key={s.vendor_id} className="whitespace-nowrap px-2.5 py-2 text-right tabular-nums" title={s.filled ? `${s.filled} items filled in at the highest rival price` : undefined}>{s.total == null ? "—" : money(s.total, cur)}</td>)}</tr>
              {rfx.questions.length > 0 && <tr className={cx(row, "font-medium")}><td className="py-2">Quality score</td>{order.map((s) => <td key={s.vendor_id} title={s.failed ?? undefined} className={cx("px-2.5 py-2 text-right tabular-nums", s.failed && "text-red-700")}>{s.low && <Dot />}{s.score}{s.failed && ", failed"}</td>)}</tr>}
              <tr><td className="pb-1.5 pt-6 font-semibold">Prices</td></tr>
              {rfx.items.map((i) => <tr key={i.id} className={row}><td className="py-2 pr-3" title={i.spec}>{i.name}</td>{order.map((s) => {
                const x = c.cells.find((k) => k.item_id === i.id && k.vendor_id === s.vendor_id)!, won = pick.get(i.id) === s.vendor_id, open = x.flags.some((f) => !f.settled), wrong = x.flags.some((f) => f.code === "wrong_spec" && !f.settled);
                return <td key={s.vendor_id} className="p-0.5 text-right"><button disabled={!x.quoted} onClick={() => setPanel({ kind: "cell", cell: x })} className={cx("w-full rounded px-1.5 py-1.5 text-right tabular-nums enabled:hover:ring-1 enabled:hover:ring-slate-400", won && "bg-emerald-100 font-semibold", (!x.usable || s.failed) && "text-slate-400")}>{open && <Dot />}{!x.quoted ? "—" : quoted ? x.as_quoted : x.price == null ? "Can’t compare" : <span className={cx(wrong && "line-through")}>{fmt(x.price, cur)}</span>}</button></td>;
              })}</tr>)}
              {rfx.questions.length > 0 && <tr><td className="pb-1.5 pt-6 font-semibold">Questionnaire answers</td></tr>}
              {rfx.questions.map((q) => <tr key={q.id} className={row}><td className="py-2 pr-3" title={q.good_answer}>{q.text}{q.must_pass && <span className="block text-sm text-slate-500">Must pass</span>}</td>{order.map((s) => { const a = c.quality.find((k) => k.question_id === q.id && k.vendor_id === s.vendor_id)!; return <td key={s.vendor_id} className="p-0.5 text-right text-sm"><button onClick={() => setPanel({ kind: "quality", q: q.id, v: s.vendor_id })} className={cx("w-full rounded px-2 py-1.5 text-right hover:ring-1 hover:ring-slate-400", a.status === "not_met" && "text-red-700", a.status === "no_answer" && "text-slate-400")}>{a.status === "unsure" && <Dot />}{a.answer}</button></td>; })}</tr>)}
              <tr><td className="pb-1.5 pt-6 font-semibold">Attached documents</td></tr>
              <tr><td />{order.map((s) => <td key={s.vendor_id} className="px-2.5 pb-4 text-right align-top text-sm">{event.replies[s.vendor_id].files.map((f) => { const d = event.replies[s.vendor_id].read?.quality.documents.find((k) => k.file === f.name); return <a key={f.name} href={file(f.name)} target="_blank" rel="noreferrer" title={d?.problem ?? f.label} className={cx("mb-1 block max-w-full truncate", link, "ml-auto")}>{d?.problem && <Dot />}{d?.what ?? f.label}</a>; })}</td>)}</tr>
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between gap-4 border-t border-slate-200 pt-3 text-sm text-slate-500"><span className="flex items-center gap-4"><span><i className="mr-1.5 inline-block h-3 w-3 rounded-sm bg-emerald-200 align-[-2px]" />Our pick</span><span><Dot />Not sure</span><span>Grey cannot win</span></span><span className="flex gap-5"><button className={link} onClick={() => setQuoted(!quoted)}>{quoted ? "Show comparable prices" : "Show as quoted"}</button><a className={link} href={`/api/rfx/${event.id}/excel`}>Export to Excel</a></span></div>
      </section>
      <Ask view={view} act={act} />
      {panel?.kind === "cell" && <CellPanel cell={c.cells.find((k) => k.item_id === panel.cell.item_id && k.vendor_id === panel.cell.vendor_id)!} view={view} act={act} file={file} close={() => setPanel(null)} />}
      {panel?.kind === "quality" && (() => { const q = rfx.questions.find((k) => k.id === panel.q)!, a = c.quality.find((k) => k.question_id === panel.q && k.vendor_id === panel.v)!, key = `quality:${panel.v}:${panel.q}`; return <Drawer title={vendor(panel.v).name} onClose={() => setPanel(null)}><h3 className="text-lg font-semibold">{q.text}</h3><p className="mt-4">{a.reason}</p>{a.excerpt && <p className="mt-3 text-slate-500">“{a.excerpt}” {a.file && <a className={link} href={file(a.file)} target="_blank" rel="noreferrer">Open the file</a>}</p>}<p className="mt-5 text-slate-500">What counts: {q.good_answer}</p><div className="mt-6 flex gap-2"><button className={btn} onClick={() => act({ action: "decide", key, how: "accept" }).catch(() => {})}>Accept</button><button className={btn2} onClick={() => act({ action: "decide", key, how: "reject" }).catch(() => {})}>Reject</button>{event.decisions[key] && <button className={btn2} onClick={() => act({ action: "decide", key, how: "undo" }).catch(() => {})}>Undo</button>}</div></Drawer>; })()}
      {panel?.kind === "checks" && <Drawer title={c.checks.length ? `${c.checks.length} to check` : "All settled"} onClose={() => setPanel(null)}>{c.checks[0] ? <CheckCard key={c.checks[0].id} k={c.checks[0]} act={act} file={file} /> : <p>Nothing left to check. You can award.</p>}</Drawer>}
      {panel?.kind === "why" && <Why view={view} act={act} close={() => setPanel(null)} />}
      {panel?.kind === "award" && best && <Drawer title="Award" onClose={() => setPanel(null)}><h3 className="text-lg font-semibold">{title}</h3><p className="mt-1">{money(best.net, cur)} in total{best.rebate > 0 && `, after ${money(best.rebate, cur)} volume discount`}.</p><ul className="mt-5 divide-y divide-slate-200 border-y border-slate-200">{Object.entries(best.shares).map(([v, s]) => <li key={v} className="py-3"><b className="font-medium">{vendor(v).name}</b> <span className="text-slate-500">{(s * 100).toFixed(0)}%, {money(s * best.gross, cur)}</span><span className="block text-sm text-slate-500">{best.picks.filter((p) => p.vendor_id === v).map((p) => rfx.items.find((i) => i.id === p.item_id)!.name).join(", ")}</span></li>)}</ul>
        <p className="mt-5 text-slate-600">{Object.keys(event.decisions).length} point{Object.keys(event.decisions).length === 1 ? "" : "s"} settled by you. {c.vendors.filter((s) => s.failed).map((s) => `${vendor(s.vendor_id).name} is out: ${s.failed}`).join(" ")}</p>
        <div className="mt-6 flex items-center gap-3">{event.award ? <p className="font-medium text-emerald-700">Awarded {new Date(event.award.at).toLocaleString("en-IN")}</p> : c.checks.length ? <button className={btn} onClick={() => setPanel({ kind: "checks" })}>Settle {c.checks.length} point{c.checks.length > 1 ? "s" : ""} first</button> : <button className={btn} onClick={() => act({ action: "award" }).catch(() => {})}>Approve this award</button>}<a className={btn2} href={`/api/rfx/${event.id}/excel`}>Download the record</a></div></Drawer>}
    </div>
  );
}

function NumberBox({ label, onSave, initial = "" }: { label: string; onSave: (n: number) => Promise<void>; initial?: string }) {
  const [t, setT] = useState(initial);
  return <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (t.trim() !== "" && Number.isFinite(+t)) void onSave(+t).catch(() => {}); }}><input aria-label={label} inputMode="decimal" value={t} onChange={(e) => setT(e.target.value)} className="w-32 rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-slate-900" /><button className={btn2} disabled={t.trim() === "" || !Number.isFinite(+t)}>Save</button></form>;
}
function CheckCard({ k, act, file }: { k: Check; act: Act; file: (n: string) => string }) {
  const decide = (how: string, value?: number) => act({ action: "decide", key: k.id, how, value });
  return <div><h3 className="text-xl font-semibold tracking-tight">{k.title}</h3><p className="mt-3">{k.detail}</p>{k.excerpt && <p className="mt-3 text-slate-500">They wrote: “{k.excerpt}”</p>}{k.file && <a className={`mt-1 inline-block text-slate-500 ${link}`} href={file(k.file)} target="_blank" rel="noreferrer">Open the file</a>}{k.hint && <p className="mt-4 rounded-lg bg-slate-50 p-4">Your rule: {k.hint}</p>}<p className="mt-4 text-slate-500">Affects {k.affects} item{k.affects === 1 ? "" : "s"}.</p>
    <div className="mt-6 flex gap-2">{k.kind === "number" ? <NumberBox label={k.title} onSave={(x) => decide("set", x)} /> : <><button className={btn} onClick={() => decide("accept").catch(() => {})}>Accept</button><button className={btn2} onClick={() => decide("reject").catch(() => {})}>Reject</button></>}</div></div>;
}
function CellPanel({ cell, view, act, file, close }: { cell: Cell; view: View; act: Act; file: (n: string) => string; close: () => void }) {
  const { event } = view, item = event.rfx.items.find((i) => i.id === cell.item_id)!, l = event.replies[cell.vendor_id].read!.prices.lines.find((x) => x.item_id === cell.item_id)!, id = `${cell.vendor_id}:${cell.item_id}`;
  const wrong = cell.flags.some((f) => f.code === "wrong_spec");
  return <Drawer title={`${event.vendors.find((v) => v.id === cell.vendor_id)!.name}: ${item.name}`} onClose={close}>
    <p className="text-3xl font-semibold tabular-nums">{cell.price == null ? "Can’t compare yet" : fmt(cell.price, event.rules.currency)}</p>
    <h3 className="mt-6 font-semibold">How we got there</h3><ol className="mt-1">{cell.steps.map((s, i) => <li key={i} className="tabular-nums">{s}</li>)}</ol>
    <h3 className="mt-6 font-semibold">Where it came from</h3><p>“{l.excerpt}” <span className="text-slate-500">{l.where}</span> <a className={link} href={file(l.file)} target="_blank" rel="noreferrer">Open the file</a></p>
    {cell.flags.length > 0 && <><h3 className="mt-6 font-semibold">Not sure about</h3><ul className="mt-1 list-disc pl-5">{cell.flags.map((f, i) => <li key={i} className={cx(f.settled && "text-slate-400 line-through")}>{f.text}</li>)}</ul></>}
    <h3 className="mb-2 mt-6 font-semibold">Your decision</h3>
    <div className="flex flex-wrap gap-2"><button className={btn2} onClick={() => act({ action: "decide", key: `${wrong ? "spec" : "line"}:${id}`, how: "accept" }).catch(() => {})}>{wrong ? "Accept what they offer" : "Price is right"}</button><button className={btn2} onClick={() => act({ action: "decide", key: `line:${id}`, how: "reject" }).catch(() => {})}>Leave it out</button>{(event.decisions[`line:${id}`] || event.decisions[`spec:${id}`]) && <button className={btn2} onClick={async () => { await act({ action: "decide", key: `line:${id}`, how: "undo" }).catch(() => {}); await act({ action: "decide", key: `spec:${id}`, how: "undo" }).catch(() => {}); }}>Undo</button>}</div>
    <p className="mb-2 mt-5 text-slate-500">Or set the right price, all charges included</p><NumberBox label="Right price" onSave={(x) => act({ action: "decide", key: `line:${id}`, how: "set", value: x })} />
  </Drawer>;
}
function Why({ view, act, close }: { view: View; act: Act; close: () => void }) {
  const { event, comparison: c } = view, r = event.rules, name = (id: string) => event.vendors.find((v) => v.id === id)!.name;
  const rule = (k: string, label: string, value: number | null | undefined) => <div key={k} className="flex items-center justify-between gap-4 py-2"><span>{label}</span><NumberBox key={String(value)} label={label} initial={value == null ? "" : String(value)} onSave={(x) => act({ action: "rule", rule: k, value: x })} /></div>;
  return <Drawer title="Why this pick" onClose={close}>
    <table className="w-full"><thead><tr className="text-left text-sm text-slate-500"><th className="font-normal">Option</th><th className="text-right font-normal">Total</th><th className="text-right font-normal">Largest share</th></tr></thead><tbody>{c.scenarios.map((s) => <tr key={s.key} className={cx("border-t border-slate-200", s.key === "recommended" && "font-semibold")}><td className="py-2.5 pr-3">{s.label}</td><td className="whitespace-nowrap text-right tabular-nums">{money(s.net, r.currency)}</td><td className="text-right tabular-nums">{(Math.max(...Object.values(s.shares)) * 100).toFixed(0)}%</td></tr>)}</tbody></table>
    {c.recommended?.note && <p className="mt-3 text-amber-800">{c.recommended.note}</p>}
    {c.vendors.some((v) => v.failed) && <><h3 className="mt-7 font-semibold">Who is out</h3><ul className="mt-1 list-disc pl-5">{c.vendors.filter((v) => v.failed).map((v) => <li key={v.vendor_id}>{name(v.vendor_id)}: {v.failed}</li>)}</ul></>}
    <h3 className="mb-1 mt-7 font-semibold">Your rules</h3><p className="mb-2 text-slate-500">Change one and everything is worked out again.</p>
    {rule("max_share_pct", "Most one vendor can get (%)", r.max_share_pct)}{rule("min_score", "Lowest quality score allowed", r.min_score)}{rule("price_gap_pct", "Warn if a price is off by more than (%)", r.price_gap_pct)}{Object.entries(r.fx).map(([k, v]) => rule(`fx:${k}`, `1 ${k} in ${r.currency}`, v))}
  </Drawer>;
}

function Ask({ view, act }: { view: View; act: Act }) {
  const { event, comparison: c } = view, box = useRef<HTMLDivElement>(null), busy = event.ask_busy;
  useEffect(() => { const el = box.current?.querySelector<HTMLElement>("[data-last]"); if (box.current && el) box.current.scrollTop = el.offsetTop - box.current.offsetTop; }, [event.answers.length, busy?.question]);
  const names = c.vendors.map((v) => event.vendors.find((x) => x.id === v.vendor_id)!.name), top = c.recommended && Object.entries(c.recommended.shares).sort((a, b) => b[1] - a[1])[0];
  const ideas = [top && names.length > 1 && `What if we drop ${event.vendors.find((v) => v.id === top[0])!.name}?`, "Where are the biggest price gaps between vendors?", event.rules.max_share_pct && `What does the ${event.rules.max_share_pct}% limit cost us?`, "Which prices are we still not sure about?"].filter((x): x is string => !!x && !event.answers.some((a) => a.question === x));
  const ask = (question: string) => act({ action: "ask", question });
  return (
    <section aria-label="Ask" className="flex min-h-0 flex-col border-l border-slate-200 pl-6">
      <div ref={box} className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto pb-4 pr-1">
        {!event.answers.length && !busy && <Say who="ai"><b className="font-semibold">Ask anything about these quotes.</b></Say>}
        {event.answers.map((a, i) => <AnswerView key={a.id} a={a} last={!busy && i === event.answers.length - 1} />)}
        {busy && <div data-last className="flex flex-col gap-4"><Say who="me">{busy.question}</Say><Say who="ai"><Waiting what={busy.what} since={busy.since} /></Say></div>}
        {event.ask_error && <Problem>{event.ask_error}</Problem>}
        {!busy && <div className="flex flex-col items-start gap-2">{ideas.slice(0, event.answers.length ? 2 : 4).map((x) => <button key={x} onClick={() => ask(x).catch(() => {})} className="rounded-xl border border-slate-200 px-3.5 py-2 text-left text-sm text-slate-600 hover:border-slate-900 hover:text-slate-900">{x}</button>)}</div>}
        {busy && <div className="min-h-[40vh] shrink-0" />}
      </div>
      <Composer label="Your question" files={false} busy={!!busy} placeholder={event.answers.length ? "Ask a follow-up" : "What if the dollar goes to 90?"} onSend={(t) => ask(t)} />
    </section>
  );
}
const say = (v: unknown) => (typeof v === "number" ? v.toLocaleString("en-IN", Math.abs(v) >= 1000 || Number.isInteger(v) ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : String(v ?? "—"));
function AnswerView({ a, last }: { a: Answer; last: boolean }) {
  const [how, setHow] = useState(false), different = (i: number) => new Set(a.rows.map((r) => r[i])).size, cols = a.columns.map((_, i) => i).filter((i) => !/_id$|_key$/.test(a.columns[i]) && different(i) > 1).sort((x, y) => different(y) - different(x) || x - y).slice(0, 4).sort((x, y) => x - y);
  function csv() { const e = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`, l = document.createElement("a"); l.href = URL.createObjectURL(new Blob(["\uFEFF" + [a.columns, ...a.rows].map((r) => r.map(e).join(",")).join("\n")], { type: "text/csv" })); l.download = "answer.csv"; l.click(); }
  return <article data-last={last || undefined} className="flex flex-col gap-4 text-[15px] leading-relaxed"><Say who="me">{a.question}</Say><div className="space-y-3">
    {a.written ? <><h3 className="text-lg font-semibold leading-snug tracking-tight">{a.written.headline}</h3><p className="text-slate-700">{a.written.answer}</p></> : <Problem>We could not write this up. The figures are below.</Problem>}
    <ResultChart chart={a.plan.chart} columns={a.columns} rows={a.rows} />
    {a.rows.length > 1 && cols.length > 1 && <div className="max-h-60 overflow-auto rounded-lg border border-slate-200"><table className="w-full text-[13px] leading-snug"><thead className="sticky top-0 bg-white"><tr>{cols.map((i) => <th key={i} className={cx("border-b border-slate-200 px-2.5 py-2 align-bottom font-medium text-slate-500", typeof a.rows[0][i] === "number" ? "text-right" : "text-left")}>{a.columns[i].replace(/_/g, " ")}</th>)}</tr></thead><tbody>{a.rows.slice(0, 100).map((r, k) => <tr key={k} className="border-b border-slate-100 last:border-0">{cols.map((i) => <td key={i} className={cx("px-2.5 py-1.5", typeof r[i] === "number" && "text-right tabular-nums")}>{say(r[i])}</td>)}</tr>)}</tbody></table></div>}
    <div className="flex gap-5 text-sm text-slate-500"><button className={link} aria-expanded={how} onClick={() => setHow(!how)}>{how ? "Hide working" : "Show working"}</button>{a.rows.length > 0 && <button className={link} onClick={csv}>Download</button>}</div>
    {how && <div className="space-y-3 rounded-lg bg-slate-50 p-4 text-sm"><p>{a.plan.approach}</p>{!!a.written?.watch_out.length && <ul className="list-disc pl-4">{a.written.watch_out.map((w, i) => <li key={i}>{w}</li>)}</ul>}{a.plan.what_if && <pre className="whitespace-pre-wrap text-xs">{JSON.stringify(a.plan.what_if, null, 1)}</pre>}<pre className="max-h-48 overflow-auto whitespace-pre-wrap text-xs">{a.plan.sql}</pre></div>}
  </div></article>;
}

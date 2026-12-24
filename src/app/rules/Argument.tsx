"use client";
import { useEffect, useRef, useState } from "react";
import { Check, CircleHelp, Loader2, Lock, X } from "lucide-react";
import { btn, btn2, cx, link } from "@/engine/ui";
import type { Event, Expect, Rule, Test } from "@/checks/types";
import type { Act, CView } from "./page";
import { Head, Sql, WORD } from "./Bits";

const STATUS: Record<Rule["status"], string> = { working: "Arguing", ask: "Needs you", ready: "Ready to approve", locked: "Approved", failed: "Stopped" };
export const says = (e?: Expect[]) => (e?.length ? e.map((x) => `${x.subject}: ${(WORD[x.result] ?? x.result).toLowerCase()}`).join(", ") : "no result");
export function Argument({ v, act }: { v: CView; act: Act }) {
  const [pick, setPick] = useState(""), r = v.rules.find((x) => x.id === pick) ?? v.rules[0]; if (!r) return null;
  const waiting = v.rules.filter((x) => x.status === "ready");
  return (
    <div className="grid min-h-0 grow grid-cols-[250px_minmax(0,6fr)_minmax(0,5fr)]">
      <nav aria-label="Rules" className="overflow-auto border-r border-slate-200"><ul>{v.rules.map((x) => <li key={x.id}><button onClick={() => setPick(x.id)} aria-current={x.id === r.id} className={cx("flex w-full gap-2.5 border-b border-slate-100 px-5 py-3 text-left text-[15px]", x.id === r.id ? "bg-slate-100" : "hover:bg-slate-50")}><Icon s={x.status} /><span>{x.plain}<span className="block text-sm text-slate-500">{STATUS[x.status]}</span></span></button></li>)}</ul>
        {waiting.length > 1 && <div className="p-4"><button className={cx(btn2, "w-full")} onClick={async () => { for (const x of waiting) await act({ do: "approve", rule: x.id }); }}>Approve all {waiting.length}</button></div>}</nav>
      <Feed key={r.id} r={r} act={act} />
      <section className="min-h-0 overflow-auto border-l border-slate-200" aria-label="The check now">
        <Head right={r.status === "locked" ? "Locked. The same for every vendor" : r.sql ? "Not approved yet" : ""}>The check</Head>
        <div className="space-y-4 px-5 py-4">
          <p className="text-[15px]">“{r.quote}”</p>
          {r.reason ? <><div><p className="text-sm text-slate-500">How it decides</p><p className="text-[15px]">{r.reason}</p>{r.decided.map((d, i) => <p key={i} className="mt-1 text-sm text-slate-600">{d}</p>)}</div><div className="rounded-lg bg-slate-50 p-3"><Sql>{r.sql}</Sql></div></> : <p className="text-[15px] text-slate-500">The SQL shows here when Claude has written it.</p>}
          <div className="flex gap-3">{r.status === "ready" && <button className={btn} onClick={() => act({ do: "approve", rule: r.id })}>Approve this check</button>}{!["working"].includes(r.status) && <button className={btn2} onClick={() => act({ do: "again", rule: r.id })}>Argue again</button>}{r.status !== "working" && <button className={`text-[15px] text-slate-500 ${link}`} onClick={() => act({ do: "remove", rule: r.id })}>Remove</button>}</div>
        </div>
        {r.tests.length > 0 && <Tests r={r} />}
      </section>
    </div>
  );
}
const Icon = ({ s }: { s: Rule["status"] }) => { const c = "mt-0.5 h-4 w-4 shrink-0 "; return s === "working" ? <Loader2 className={c + "animate-spin"} /> : s === "locked" ? <Lock className={c + "text-emerald-700"} /> : s === "ready" ? <Check className={c + "text-emerald-700"} /> : s === "ask" ? <CircleHelp className={c + "text-amber-700"} /> : <X className={c + "text-red-700"} />; };

function Feed({ r, act }: { r: Rule; act: Act }) {
  const end = useRef<HTMLDivElement>(null), n = r.events.length, live = r.status === "working";
  useEffect(() => { if (live) end.current?.scrollIntoView({ block: "end", behavior: "smooth" }); }, [n, live]);
  const ask = r.tests.filter((t) => t.options);
  return (
    <section className="min-h-0 overflow-auto bg-slate-50" aria-label="The argument">
      <Head right={r.tests.length ? `${r.tests.filter((t) => t.ok).length} of ${r.tests.length} tests pass` : ""}>The argument</Head>
      <ol className="space-y-3 px-5 py-4">{r.events.map((e) => <Say key={e.id} e={e} />)}</ol>
      {ask.map((t) => <div key={t.id} className="mx-5 mb-4 rounded-lg border border-amber-300 bg-amber-50 p-4 text-[15px]"><p className="font-medium">Your RFx is not clear here. What did you mean?</p>{t.settled && <p className="mt-1">{t.settled}</p>}<Given t={t} /><div className="mt-3 flex flex-wrap gap-2">{t.options!.map((o, i) => <button key={i} className={cx(btn2, "bg-white text-left")} onClick={() => act({ do: "answer", rule: r.id, test: t.id, option: i })}><span>{says(o.expect)} <span className="text-slate-500">({o.by})</span></span></button>)}</div></div>)}
      {r.invented && <Meaning r={r} act={act} />}
      <div ref={end} />
    </section>
  );
}
/** An AI made up a number. The buyer accepts it or says what they really mean. */
function Meaning({ r, act }: { r: Rule; act: Act }) {
  const [x, setX] = useState("");
  return <div className="mx-5 mb-4 rounded-lg border border-amber-300 bg-amber-50 p-4 text-[15px]"><p className="font-medium">Your RFx leaves this open. What did you mean?</p><p className="mt-1">Claude chose this by itself: {r.assumed || r.reason}</p><div className="mt-3 flex flex-wrap items-center gap-2"><button className={cx(btn2, "bg-white")} onClick={() => act({ do: "meaning", rule: r.id })}>Yes, use that</button><form className="flex min-w-72 grow gap-2" onSubmit={(e) => { e.preventDefault(); void act({ do: "meaning", rule: r.id, text: x }); }}><input required aria-label="Say what you mean" placeholder="Or say it yourself" value={x} onChange={(e) => setX(e.target.value)} className="min-w-0 grow rounded-lg border border-slate-300 bg-white px-3 py-2" /><button className={cx(btn2, "bg-white")}>Use mine</button></form></div></div>;
}
const Given = ({ t }: { t: Test }) => <div className="mt-2 space-y-0.5 font-mono text-[12.5px]">{t.rows.map((x, i) => <p key={i}>{x.table}: {x.cells.map((c) => `${c.column} = ${c.value ?? "empty"}`).join(", ")}</p>)}{!t.rows.length && <p>All tables empty</p>}</div>;
const JOB: Record<Event["role"], string> = { maker: "writes the check", critic: "tries to break it", judge: "neutral judge", referee: "referee", buyer: "decides" };
/** The maker speaks on the left, the critics on the right, and code across the middle. */
function Say({ e }: { e: Event }) {
  const [open, setOpen] = useState(false), code = e.role === "referee", right = e.role === "critic" || e.role === "judge", secs = e.ms ? `${Math.round(e.ms / 1000)}s` : "";
  return (
    <li className={cx("rounded-lg border px-4 py-3 text-[15px]", code ? (e.good ? "border-emerald-300 bg-emerald-50" : e.state === "failed" ? "border-red-300 bg-red-50" : "border-amber-300 bg-amber-50") : "border-slate-200 bg-white", !code && (right ? "ml-14" : "mr-14"))}>
      <p className="flex justify-between gap-4 text-sm"><span><b className="font-semibold">{e.who}</b> <span className="text-slate-500">{JOB[e.role]}</span></span><span className="text-slate-500">{secs}</span></p>
      <p className="mt-0.5 flex items-center gap-2">{e.state === "run" && <Loader2 className="h-4 w-4 shrink-0 animate-spin" />}{e.say}{e.state === "run" && "…"}</p>
      {!!e.points?.length && <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-slate-700">{e.points.map((p, i) => <li key={i}>{p}</li>)}</ul>}
      {e.sent && <button onClick={() => setOpen(!open)} className={`mt-2 text-sm text-slate-500 ${link}`}>{open ? "Hide" : "See everything it was sent and sent back"}</button>}
      {open && <div className="mt-2 space-y-2 border-t border-slate-200 pt-2 text-sm"><p className="text-slate-500">Sent to {e.model}. It saw nothing else about you or the vendors.</p><pre className="max-h-72 overflow-auto whitespace-pre-wrap font-mono text-[12px]">{e.sent}</pre>{e.raw && <><p className="text-slate-500">Its raw answer</p><pre className="max-h-72 overflow-auto whitespace-pre-wrap break-words font-mono text-[12px]">{pretty(e.raw)}</pre></>}</div>}
    </li>
  );
}
const pretty = (s: string) => { try { return JSON.stringify(JSON.parse(s), null, 1); } catch { return s; } };
function Tests({ r }: { r: Rule }) {
  const [open, setOpen] = useState("");
  return <div className="border-t border-slate-200"><Head right="Run by code">Tests it must pass</Head><ul>{r.tests.map((t) => <li key={t.id} className="border-b border-slate-100"><button onClick={() => setOpen(open === t.id ? "" : t.id)} aria-expanded={open === t.id} className="flex w-full gap-2.5 px-5 py-2 text-left text-sm hover:bg-slate-50">{t.ok ? <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-label="passed" /> : t.ok === false ? <X className="mt-0.5 h-4 w-4 shrink-0 text-red-700" aria-label="failed" /> : <span className="w-4 shrink-0" />}<span className="grow">{t.name}</span><span className="text-slate-500">{t.by}</span></button>{open === t.id && <div className="px-5 pb-3 pl-11 text-sm text-slate-700"><p>{t.why}</p><Given t={t} /><p className="mt-2">Right answer: {says(t.expect)}</p>{t.got && !t.ok && <p>The SQL said: {says(t.got)}</p>}{t.error && <p>{t.error}</p>}</div>}</li>)}</ul></div>;
}

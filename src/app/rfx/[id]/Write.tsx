"use client";
import { useEffect, useRef, type ReactNode } from "react";
import { Composer, Problem, Say, Waiting, btn, day, form, link } from "@/engine/ui";
import type { Act, View } from "./page";

export function Write({ view, act, next }: { view: View; act: Act; next: () => void }) {
  const { event } = view, { rfx } = event, end = useRef<HTMLDivElement>(null), last = event.chat.at(-1);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [event.chat.length, event.chat_busy]);
  const say = (text: string) => act({ action: "say", text }).catch(() => {});
  const sites = rfx.items.some((i) => i.group), paid = rfx.items.some((i) => i.last_price != null);
  return (
    <div className="mx-auto grid h-full max-w-[1480px] grid-cols-[minmax(340px,2fr)_3fr] gap-8 px-6 py-5">
      <section aria-label="Chat" className="flex min-h-0 flex-col">
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pb-5 pr-2">
          {event.chat.map((m, i) => <Say key={i} who={m.who === "buyer" ? "me" : "ai"}>{m.text}{!!m.files?.length && <span className="mt-1 block text-sm opacity-70">{m.files.join(", ")}</span>}</Say>)}
          {!event.chat_busy && last?.who === "ai" && !!last.options?.length && <div className="flex flex-col items-start gap-2">{last.options.map((o) => <button key={o} onClick={() => say(o)} className="rounded-xl border border-slate-300 px-4 py-2 text-left text-[15px] hover:border-slate-900">{o}</button>)}</div>}
          {event.chat_busy && <Say who="ai"><Waiting {...event.chat_busy} /></Say>}
          {event.chat_error && <Problem>That did not work: {event.chat_error} <button className={link} onClick={() => say("Please try again.")}>Try again</button></Problem>}
          <div ref={end} />
        </div>
        <Composer label="Message" busy={!!event.chat_busy} placeholder="Answer, or ask for any change" onSend={(t, f) => act(f.length ? form(t, f) : { action: "say", text: t })} />
      </section>
      <section aria-label="RFx" className="flex min-h-0 flex-col rounded-xl border border-slate-200">
        <header className="flex shrink-0 items-center justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <h1 className="text-lg font-semibold tracking-tight">{rfx.title || "Your RFx"}</h1>
          <button className={btn} disabled={!rfx.items.length || !event.vendors.length || !!event.chat_busy} onClick={next}>Go to vendors →</button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 text-[15px] leading-relaxed">
          <Part title="Scope">{rfx.scope && <>{rfx.scope}{rfx.supply_from && <span className="block text-slate-500">{day(rfx.supply_from)} to {day(rfx.supply_to) ?? "?"}</span>}</>}</Part>
          <Part title="Line items" count={rfx.items.length}>{rfx.items.length > 0 && (
            <table className="w-full"><thead><tr className="text-left text-sm text-slate-500"><th className="font-normal">Item</th>{sites && <th className="font-normal">Site</th>}<th className="text-right font-normal">Quantity</th>{paid && <th className="pl-4 text-right font-normal">Last price<span className="block text-xs text-slate-400">only you see this</span></th>}</tr></thead>
              <tbody>{rfx.items.map((i) => <tr key={i.id} className="border-t border-slate-100 align-top"><td className="py-2 pr-4" title={`From: ${i.source}`}>{i.name}<span className="block text-sm text-slate-500">{i.spec}</span></td>{sites && <td className="py-2 pr-4 text-slate-600">{i.group}</td>}<td className="whitespace-nowrap py-2 text-right tabular-nums">{i.qty == null ? <span className="text-amber-700">Not given</span> : `${i.qty.toLocaleString("en-IN")} ${i.unit}`}</td>{paid && <td className="py-2 text-right tabular-nums">{i.last_price?.toFixed(2)}</td>}</tr>)}</tbody></table>)}</Part>
          <Part title="Questionnaire" count={rfx.questions.length}>{rfx.questions.length > 0 && <ol className="list-decimal space-y-1.5 pl-5">{rfx.questions.map((q) => <li key={q.id} title={q.good_answer}>{q.text}{q.must_pass && <span className="ml-2 text-sm font-medium text-red-700">Must pass</span>}</li>)}</ol>}</Part>
          <Part title="Terms" count={rfx.terms.length}>{rfx.terms.length > 0 && <ul className="list-disc space-y-1.5 pl-5">{rfx.terms.map((t, i) => <li key={i}>{t.text} <span className="text-sm text-slate-400">{t.source}</span></li>)}</ul>}</Part>
          <Part title="Vendors" count={event.vendors.length}>{event.vendors.length > 0 && <ul>{event.vendors.map((v) => <li key={v.id}>{v.name} <span className="text-slate-500">{v.channel}{v.address && `, ${v.address}`}</span></li>)}</ul>}</Part>
        </div>
      </section>
    </div>
  );
}
function Part({ title, count, children }: { title: string; count?: number; children: ReactNode }) {
  return <div className="border-b border-slate-100 py-5 last:border-0"><h2 className={children ? "mb-2 font-semibold" : "font-semibold text-slate-300"}>{title}{!!count && <span className="ml-2 font-normal text-slate-400">{count}</span>}</h2>{children}</div>;
}

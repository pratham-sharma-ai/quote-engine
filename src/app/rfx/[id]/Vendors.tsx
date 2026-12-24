"use client";
import { useState } from "react";
import type { RfxEvent, Vendor } from "@/engine/types";
import { Composer, Drawer, Problem, Waiting, btn, btn2, day, form, link } from "@/engine/ui";
import type { Act, View } from "./page";

/** Opens the buyer's own WhatsApp or email with the message ready. They stay in the app they already use. */
function channelLink(v: Vendor, subject: string, text: string) {
  const phone = v.address.replace(/\D/g, "");
  if (v.channel === "whatsapp" || (v.channel === "phone" && phone)) return `https://wa.me/${phone.length === 10 ? `91${phone}` : phone}?text=${encodeURIComponent(text)}`;
  if (v.channel === "email") return `mailto:${v.address}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`;
  return null;
}
const replyUrl = (v: Vendor) => `${window.location.origin}/reply/${v.token}`;
const invite = (ev: RfxEvent, v: Vendor) => `Hello ${v.name},\n\nPlease quote for: ${ev.rfx.title} (${ev.rfx.items.length} items).${ev.rfx.reply_by ? ` We need your reply by ${day(ev.rfx.reply_by)}.` : ""}\n\nDetails are here: ${replyUrl(v)}\n\nReply any way you like: type your prices, or send your Excel, PDF or a photo of your rate card.\n\nThank you`;

export function Vendors({ view, act, next }: { view: View; act: Act; next: () => void }) {
  const { event, comparison } = view, [open, setOpen] = useState<string | null>(null), v = event.vendors.find((x) => x.id === open);
  const replied = event.vendors.filter((x) => event.replies[x.id].read).length, reading = event.vendors.some((x) => event.replies[x.id].busy);
  return (
    <div className="h-full overflow-y-auto"><div className="mx-auto max-w-3xl px-6 pb-16 pt-12">
      <h1 className="text-3xl font-semibold tracking-tight">{replied ? `${replied} of ${event.vendors.length} vendors replied` : "Send it to your vendors"}</h1>
      <p className="mb-7 mt-2 text-lg text-slate-500">Vendors reply however they like. We read each reply as it arrives.</p>
      <ul className="divide-y divide-slate-200 border-y border-slate-200">{event.vendors.map((x) => {
        const r = event.replies[x.id], s = comparison.vendors.find((k) => k.vendor_id === x.id), stale = r.read && r.read.rfx_version !== event.rfx.version;
        return <li key={x.id} className="flex items-center justify-between gap-4 py-4">
          <button onClick={() => setOpen(x.id)} className="min-w-0 text-left"><span className="block font-medium hover:underline">{x.name}</span>
            <span className="block text-[15px] text-slate-500">{r.busy ? <Waiting {...r.busy} /> : r.error ? <span className="text-red-700">Could not read it</span> : r.read && s ? `${s.quoted} of ${event.rfx.items.length} prices${s.score != null ? `, quality ${s.score}` : ""}` : r.sent_at ? "Waiting for a reply" : `By ${x.channel}`}</span></button>
          {stale && !r.busy ? <button className={btn2} onClick={() => act({ action: "read", vendor: x.id }).catch(() => {})}>RFx changed. Read again</button>
            : <button className={btn2} onClick={() => setOpen(x.id)}>{r.files.length ? "Open" : r.sent_at ? "Add reply" : "Send"}</button>}
        </li>;
      })}</ul>
      <div className="mt-7 flex items-center justify-between">
        {view.has_samples ? <button className={`text-slate-500 ${link}`} onClick={() => act({ action: "sample_replies" }).catch(() => {})}>Use sample replies</button> : <span />}
        <button className={btn} disabled={!replied || reading} onClick={next}>Compare →</button>
      </div>
      {v && <VendorDrawer key={v.id} v={v} view={view} act={act} close={() => setOpen(null)} />}
    </div></div>
  );
}

function VendorDrawer({ v, view, act, close }: { v: Vendor; view: View; act: Act; close: () => void }) {
  const { event } = view, r = event.replies[v.id], [drafting, setDrafting] = useState(false), [copied, setCopied] = useState(false);
  const go = channelLink(v, `Request for quote: ${event.rfx.title}`, invite(event, v));
  const copy = async (t: string) => { await navigator.clipboard.writeText(t); setCopied(true); setTimeout(() => setCopied(false), 1500); };
  const sent = () => { if (!r.sent_at) act({ action: "sent", vendor: v.id }).catch(() => {}); };
  const lines = r.read?.prices.lines.filter((l) => l.state !== "not_quoted") ?? [], names = new Map(event.rfx.items.map((i) => [i.id, i.name]));
  return (
    <Drawer title={v.name} onClose={close}><div className="space-y-8">
      {!r.files.length && <section><h3 className="mb-2 font-semibold">1. Send the request</h3>
        <pre className="whitespace-pre-wrap rounded-lg bg-slate-50 p-4 font-sans text-[15px]">{invite(event, v)}</pre>
        <div className="mt-3 flex flex-wrap gap-2">{go && <a href={go} target="_blank" rel="noreferrer" onClick={sent} className={btn}>Open {v.channel === "email" ? "email" : "WhatsApp"}</a>}<button className={btn2} onClick={() => { void copy(invite(event, v)); sent(); }}>{copied ? "Copied" : "Copy"}</button><a href={replyUrl(v)} target="_blank" rel="noreferrer" className={btn2}>See what they see</a></div></section>}
      {r.error && <Problem>{r.error} <button className={link} onClick={() => act({ action: "read", vendor: v.id }).catch(() => {})}>Try again</button></Problem>}
      {r.files.length > 0 && <section><h3 className="mb-2 font-semibold">What they sent</h3><ul className="space-y-1">{r.files.map((f) => <li key={f.name}><a className={link} target="_blank" rel="noreferrer" href={`/api/rfx/${event.id}/file/${encodeURIComponent(f.name)}`}>{f.label}</a></li>)}</ul>{r.busy && <p className="mt-2"><Waiting {...r.busy} /></p>}</section>}
      {r.read && <section><h3 className="mb-2 font-semibold">What we read <span className="font-normal text-slate-500">in {r.read.seconds} seconds</span></h3>
        <ul className="list-disc space-y-1 pl-5">
          <li>{lines.length} of {event.rfx.items.length} prices</li>
          {r.read.prices.charges.map((c, i) => <li key={i}>{c.label}: {c.amount == null ? <span className="text-amber-700">extra, no amount given</span> : `${c.amount} ${c.kind === "percent" ? "%" : c.currency}`} <span className="text-slate-500">“{c.excerpt}”</span></li>)}
          {r.read.prices.rebate && <li>{r.read.prices.rebate.pct}% back above {r.read.prices.rebate.min_spend.toLocaleString("en-IN")}</li>}
          {r.read.prices.payment_days != null && <li>{r.read.prices.payment_days} days credit</li>}
          {r.read.prices.other_notes.map((n, i) => <li key={`n${i}`}>{n}</li>)}
          {r.read.quality.documents.map((d) => <li key={d.file}>{d.what}{d.valid_until && `, valid to ${day(d.valid_until)}`}{d.problem && <span className="text-amber-700">. {d.problem}</span>}</li>)}
        </ul>
        <details className="mt-3"><summary className="cursor-pointer text-slate-500">Every price, with the exact words</summary><table className="mt-2 w-full text-sm"><tbody>{lines.map((l) => <tr key={l.item_id} className="border-t border-slate-100 align-top"><td className="py-1.5 pr-3">{names.get(l.item_id)}</td><td className="py-1.5 pr-3 text-slate-500">“{l.excerpt}”<span className="block text-xs">{l.where}</span></td></tr>)}</tbody></table></details></section>}
      {r.read && <section><h3 className="mb-2 font-semibold">Ask them to clear things up</h3>
        {r.follow_up ? <><pre className="whitespace-pre-wrap rounded-lg bg-slate-50 p-4 font-sans text-[15px]">{r.follow_up}</pre><div className="mt-3 flex gap-2">{channelLink(v, `Your quote: ${event.rfx.title}`, r.follow_up) && <a className={btn} target="_blank" rel="noreferrer" href={channelLink(v, `Your quote: ${event.rfx.title}`, `${r.follow_up}\n\n${replyUrl(v)}`)!}>Open {v.channel === "email" ? "email" : "WhatsApp"}</a>}<button className={btn2} onClick={() => copy(r.follow_up!)}>{copied ? "Copied" : "Copy"}</button></div></>
          : <button className={btn2} disabled={drafting} onClick={async () => { setDrafting(true); await act({ action: "follow_up", vendor: v.id }).catch(() => {}); setDrafting(false); }}>{drafting ? "Writing…" : "Write the message"}</button>}</section>}
      <section><h3 className="mb-2 font-semibold">{r.files.length ? "Add their next message" : "2. Or add their reply here"}</h3>
        <Composer label="Vendor reply" rows={3} busy={!!r.busy} send="Add" placeholder="Paste their message, or add their file or photo" onSend={(t, f) => act(form(t, f, { vendor: v.id }))} /></section>
    </div></Drawer>
  );
}

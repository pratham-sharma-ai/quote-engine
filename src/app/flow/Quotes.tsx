"use client";
import { RotateCw, Trash2 } from "lucide-react";
import type { FlowView } from "@/app/api/flow/route";
import { ONLINE } from "@/flow/online";
import { Ask, Drop, More, Reading, Steps, Table, fileUrl, type Post } from "./Bits";
export function Quotes({ v, post }: { v: FlowView; post: Post }) {
  const qs = v.questions.filter((q) => !(q.key.startsWith("rfx:") || /^rule:\d+$/.test(q.key))), T = v.tables, busy = v.quotes.some((d) => d.state === "reading");
  if (!v.quotes.length) return <Drop many title="Add all vendor files" kind="quotes" post={post} />;
  return <div className="space-y-8">
    <div>{v.quotes.map((d) => { const mine = v.offers.filter((o) => o.vendor === d.id), n = (s: string) => mine.filter((o) => o.state === s).length, rows = T.quotes.filter((r) => r.vendor === d.id), say = [n("ok") && `${n("ok")} clear`, n("hold") && `${n("hold")} on hold`, n("out") && `${n("out")} break a rule`, n("missing") + n("refused") && `${n("missing") + n("refused")} not offered`].filter(Boolean).join(", ");
      return <More key={d.id} title={<span className="font-medium">{d.label}</span>} right={d.state === "reading" ? <Reading d={d} /> : d.state === "failed" ? <span className="text-red-700">Not read</span> : say}>
        {d.error && <p className="mb-3 text-[15px] text-red-700">{d.error}</p>}
        {rows.length > 0 && <Table rows={rows.map((r) => ({ ...r, item: T.rfx_items.find((i) => i.item_code === r.item_code)?.name ?? "Not in your RFx", per: `${r.per_qty === 1 ? "" : `${r.per_qty} `}${r.per_unit ?? ""}`, state: { ok: "Clear", hold: "On hold", out: "Breaks a rule", refused: "Refused", missing: "" }[mine.find((o) => o.item_code === r.item_code)?.state ?? "missing"] }))} cols={["item", "their_words", "price", "currency", "per", "price_inr", "state"]} names={{ item: "Your item", their_words: "Their words", price: "Their price", currency: "Currency", per: "Per", price_inr: "₹ per unit", state: "" }} />}
        <div className="mt-4">{(["charges", "discounts", "terms", "notes", "answers"] as const).map((t) => { const x = T[t].filter((r) => r.vendor === d.id).map((r) => { const y = { ...r }; delete y.vendor; return y; }); return x.length ? <More key={t} title={{ charges: "Extra charges", discounts: "Discounts", terms: "Payment", notes: "Good to know", answers: "Answers to your rules" }[t]} right={x.length}><Table rows={x} /></More> : null; })}
          {d.steps.length > 0 && <More title="How was this checked?" right={d.state === "done" ? `${d.agreed} values agree${d.fixed ? `, ${d.fixed} settled by the judges` : ""}` : undefined}><Steps d={d} /></More>}</div>
        <div className="mt-4 flex gap-5 text-sm text-slate-600"><a href={fileUrl(d.file)} target="_blank" rel="noreferrer" className="underline underline-offset-4">Open {d.name}</a>{!ONLINE && d.state !== "reading" && <><button className="inline-flex items-center gap-1.5" onClick={() => void post({ do: "again", id: d.id })}><RotateCw className="h-4 w-4" aria-hidden />Read again</button><button className="inline-flex items-center gap-1.5" onClick={() => void post({ do: "remove", id: d.id })}><Trash2 className="h-4 w-4" aria-hidden />Remove</button></>}</div>
      </More>; })}</div>
    {!busy && <Ask list={qs} post={post} />}
    {!ONLINE && <Drop many small title="Add more files" kind="quotes" post={post} />}
  </div>;
}

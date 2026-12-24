"use client";
import { useState } from "react";
import { btn2, cx } from "@/engine/ui";
import type { Act, CView } from "./page";
import { Head, Rows, Sql } from "./Bits";

/** Left: the RFx as written. Right: what it became. */
export function Request({ v, act, busy }: { v: CView; act: Act; busy: boolean }) {
  const [text, setText] = useState("");
  const flat = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim(), rule = (l: string) => l.length > 20 && v.rules.find((r) => flat(l).includes(flat(r.quote)) || flat(r.quote).includes(flat(l.replace(/^\d+\.\s*/, "")))), skip = (l: string) => v.skipped.find((s) => flat(l).includes(flat(s.quote)));
  return (
    <div className="grid min-h-0 grow grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <section className="flex min-h-0 flex-col border-r border-slate-200" aria-label="The RFx">
        <div className="min-h-0 grow overflow-auto"><Head>The RFx</Head>
          <div className="space-y-2 px-5 py-4 text-[15px] leading-relaxed">{v.rfx.split("\n").filter(Boolean).map((l, i) => { const r = rule(l), s = !r && skip(l); return <div key={i} className={cx(r && "-mx-2 rounded bg-emerald-50 px-2 py-1", s && "-mx-2 rounded bg-slate-100 px-2 py-1", i === 0 && "font-semibold")}>{l}{r && <p className="text-sm text-emerald-800">Becomes a check</p>}{s && <p className="text-sm text-slate-500">No check: {s.why.charAt(0).toLowerCase() + s.why.slice(1)}</p>}</div>; })}</div></div>
        <form className="flex shrink-0 gap-2 border-t border-slate-200 p-4" onSubmit={async (e) => { e.preventDefault(); await act({ do: "add", text }); setText(""); }}><input aria-label="Add a rule in your own words" value={text} onChange={(e) => setText(e.target.value)} placeholder="Add a rule in your own words" className="min-w-0 grow rounded-lg border border-slate-300 px-3 py-2 text-[15px]" /><button className={btn2} disabled={busy || text.trim().length < 8 || !v.item_count}>Add</button></form>
      </section>
      <section className="min-h-0 overflow-auto" aria-label="The database"><Head right="Filled by code">The database</Head>
        {v.data ? <Rows name="rfx_items" rows={v.data.rfx_items} /> : <p className="p-5 text-[15px] text-slate-500">Run a quote first.</p>}
        <div className="border-t border-slate-200 px-5 py-4"><p className="mb-2 text-sm text-slate-500">All the tables. Vendor quotes go into the last three.</p><Sql>{v.ddl}</Sql></div>
      </section>
    </div>
  );
}

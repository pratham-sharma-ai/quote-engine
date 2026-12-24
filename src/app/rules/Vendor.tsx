"use client";
import { useState } from "react";
import type { CView } from "./page";
import { Source } from "../table/Source";
import { Head, Rows } from "./Bits";

/** Left: the vendor's own file. Right: the rows it became. Click a row to see where it came from. */
export function Vendor({ v }: { v: CView }) {
  const [on, setOn] = useState<string | null>(null), run = v.run; if (!run || !v.data) return <p className="p-8 text-slate-500">No quote has been read yet.</p>;
  const line = run.lines.find((l) => l.match?.codes.includes(on ?? "")), quote = on === "vendor" ? run.payment?.quote : run.charges.find((c) => c.label === on)?.quote;
  const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(), key = words(quote ?? "").slice(0, 25), one = key ? run.text.findIndex((t) => words(t).includes(key)) : -1, found = one >= 0 || !key ? one : run.text.findIndex((t, i) => words(`${t} ${run.text[i + 1] ?? ""}`).includes(key));
  const pick = (r: Record<string, unknown>) => setOn(String(r.item_code ?? r.label ?? "vendor"));
  return (
    <div className="grid min-h-0 grow grid-cols-[minmax(0,5fr)_minmax(0,8fr)]">
      <Source run={run} at={line?.proof?.at ?? (found >= 0 ? found : null)} />
      <section className="min-h-0 overflow-auto" aria-label="The rows it became"><Head right="Click a row to see its source">What went into the database</Head>
        {(line || quote) && <p className="border-b border-slate-200 bg-amber-50 px-5 py-3 text-[15px]">Their words: “{line?.quote ?? quote}”</p>}
        <Rows name="charges" rows={v.data.charges} on={on} pick={pick} /><Rows name="terms" rows={v.data.terms} on={on} pick={pick} /><Rows name="quotes" rows={v.data.quotes} on={on} pick={pick} />
      </section>
    </div>
  );
}

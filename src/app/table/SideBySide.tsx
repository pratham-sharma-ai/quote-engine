"use client";
import { TriangleAlert } from "lucide-react";
import { cx } from "@/engine/ui";
import type { View } from "@/pipeline/types";
import { money } from "./Engine";

/** The same items, the same unit, the same currency. A price with an open question is never called the cheapest. */
export function SideBySide({ v, open }: { v: View; open: (id: string) => void }) {
  const runs = v.runs.filter((r) => r.steps.match.state === "done");
  if (!runs.length) return <p className="p-8 text-slate-500">Run the engine on a quote first.</p>;
  const unit = v.items[0]?.unit ?? "item";
  return (
    <div className="min-h-0 grow overflow-auto">
      <table className="w-full text-[15px]">
        <thead className="sticky top-0 z-10 bg-white text-left"><tr className="[&>th]:border-b [&>th]:border-slate-200 [&>th]:px-4 [&>th]:py-3"><th className="pl-6! font-normal text-slate-500">Price for one {unit}</th>{runs.map((r) => <th key={r.id} className="text-right font-semibold"><button onClick={() => open(r.id)} className="hover:underline">{r.label.split(" ").slice(0, 2).join(" ")}</button></th>)}</tr></thead>
        <tbody>{v.items.map((i) => {
          const cells = runs.map((r) => v.calc[r.id].rows.find((x) => x.code === i.code)), sure = cells.flatMap((c) => (c?.price != null && !c.plus.length && (c.settled || !c.flags.length) ? [c.price] : [])), best = Math.min(...sure);
          return <tr key={i.code} className="border-b border-slate-100"><td className="py-2 pl-6 pr-4">{i.name}</td>{cells.map((c, k) => {
            const doubt = c && !c.settled && c.flags.length > 0, win = c?.price === best && !doubt && !c.plus.length;
            return <td key={k} className={cx("tabular px-4 py-2 text-right", win && "bg-emerald-50 font-semibold", !c && "text-slate-400")}>{!c ? "No price" : <span title={doubt ? c.flags.map((f) => f.text).join(" ") : c.steps.join(" ")} className="inline-flex items-center gap-1.5">{doubt && <TriangleAlert className="h-3.5 w-3.5 text-amber-700" aria-label="To check" />}{c.price == null ? "Needs an answer" : money(c.price, v.currency)}{c.plus.length > 0 && <span className="text-sm text-amber-800">+ {c.plus.join(", ")}</span>}</span>}</td>;
          })}</tr>;
        })}</tbody>
      </table>
      <p className="px-6 py-4 text-sm text-slate-500">Green is the cheapest price with nothing left to check.</p>
    </div>
  );
}

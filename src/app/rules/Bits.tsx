"use client";
import type { ReactNode } from "react";
import { Check, CircleHelp, X } from "lucide-react";
import { cx } from "@/engine/ui";
import type { Cell } from "@/checks/types";

export const Head = ({ children, right }: { children: ReactNode; right?: ReactNode }) => <div className="sticky top-0 z-10 flex min-h-11 items-center justify-between gap-4 border-b border-slate-200 bg-white px-5 py-2 text-[15px]"><h2 className="font-medium">{children}</h2><div className="text-sm text-slate-500">{right}</div></div>;
const KEY = /\b(SELECT|FROM|WHERE|LEFT|INNER|JOIN|ON|CASE|WHEN|THEN|ELSE|END|AS|AND|OR|NOT|IN|IS|NULL|WITH|ORDER BY|GROUP BY|UNION ALL|CREATE TABLE|TEXT|REAL|COALESCE|CAST)\b/g;
/** SQL with line breaks at each clause and the SQL words in bold. */
export function Sql({ children }: { children: string }) {
  const s = children.replace(/\s*\n\s*/g, "\n").replace(/\s+(FROM|WHERE|LEFT JOIN|(?<!LEFT )JOIN|ORDER BY|GROUP BY|WHEN|ELSE|UNION ALL)\b/g, (m, k) => `\n${["WHEN", "ELSE"].includes(k) ? "  " : ""}${k}`);
  return <pre className="whitespace-pre-wrap break-words font-mono text-[12.5px] leading-relaxed">{s.split(KEY).map((p, i) => (i % 2 ? <b key={i} className="font-semibold">{p}</b> : p))}</pre>;
}
export const show = (c: Cell | undefined) => (c == null ? <span className="text-slate-400">empty</span> : typeof c === "number" ? String(Math.round(c * 100) / 100) : c);
export function Rows({ name, rows, on, pick }: { name: string; rows: Record<string, Cell>[]; on?: string | null; pick?: (r: Record<string, Cell>) => void }) {
  if (!rows.length) return <div className="px-5 py-3 text-sm"><p className="font-mono font-medium">{name}</p><p className="mt-1 text-slate-500">No rows</p></div>;
  const cols = Object.keys(rows[0]), id = (r: Record<string, Cell>) => String(r.item_code ?? r.label ?? "vendor");
  return <div className="py-3"><p className="px-5 text-sm"><span className="font-mono font-medium">{name}</span> <span className="text-slate-500">{rows.length} row{rows.length === 1 ? "" : "s"}</span></p>
    <table className="tabular mt-1 w-full text-sm"><thead><tr className="text-left text-slate-500">{cols.map((c) => <th key={c} className="border-b border-slate-200 py-1.5 pr-3 font-mono text-xs font-normal first:pl-5">{c}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i} onClick={() => pick?.(r)} className={cx("border-b border-slate-100", pick && "cursor-pointer hover:bg-slate-50", on === id(r) && "bg-amber-100")}>{cols.map((c) => <td key={c} className="py-1.5 pr-3 first:pl-5">{show(r[c])}</td>)}</tr>)}</tbody></table></div>;
}
export const WORD: Record<string, string> = { pass: "Pass", fail: "Fail", not_stated: "Not stated" };
export function Verdict({ r }: { r: string }) {
  const I = r === "pass" ? Check : r === "fail" ? X : CircleHelp;
  return <span className={cx("inline-flex items-center gap-1 whitespace-nowrap", r === "pass" ? "text-emerald-700" : r === "fail" ? "text-red-700" : "text-amber-800")}><I className="h-4 w-4" aria-hidden />{WORD[r] ?? r}</span>;
}

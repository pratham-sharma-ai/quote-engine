"use client";
import { useState } from "react";
import { btn2, cx, link } from "@/engine/ui";
import type { CView } from "./page";
import { Head, Sql, Verdict, show } from "./Bits";

const ORDER = ["fail", "not_stated", "pass"];
export function Results({ v }: { v: CView }) {
  const [pick, setPick] = useState(""), [row, setRow] = useState(""), [sent, setSent] = useState(false);
  const count = (rows: { result: string }[], r: string) => rows.filter((x) => x.result === r).length;
  const list = [...v.results].sort((a, b) => +!!count(b.rows, "fail") - +!!count(a.rows, "fail")), cur = list.find((x) => x.rule === pick) ?? list[0]; if (!cur) return null;
  const rule = v.rules.find((r) => r.id === cur.rule)!, rows = [...cur.rows].sort((a, b) => ORDER.indexOf(a.result) - ORDER.indexOf(b.result)), sel = rows.find((r) => r.subject === row) ?? rows[0];
  const sum = (x: typeof cur) => (x.error ? "Could not run" : !x.rows.length ? "Nothing to report" : ORDER.filter((r) => count(x.rows, r)).map((r) => `${count(x.rows, r)} ${{ pass: "pass", fail: "fail", not_stated: "not stated" }[r]}`).join(", "));
  const worst = (x: typeof cur) => ORDER.find((r) => count(x.rows, r)) ?? "pass";
  return (
    <div className="grid min-h-0 grow grid-cols-[250px_minmax(0,6fr)_minmax(0,5fr)]">
      <nav aria-label="Checks" className="overflow-auto border-r border-slate-200"><ul>{list.map((x) => <li key={x.rule}><button onClick={() => { setPick(x.rule); setRow(""); setSent(false); }} aria-current={x === cur} className={cx("w-full border-b border-slate-100 px-5 py-3 text-left text-[15px]", x === cur ? "bg-slate-100" : "hover:bg-slate-50")}>{v.rules.find((r) => r.id === x.rule)!.plain}<span className={cx("block text-sm", worst(x) === "fail" ? "text-red-700" : worst(x) === "not_stated" ? "text-amber-800" : "text-slate-500")}>{sum(x)}</span></button></li>)}</ul></nav>
      <section className="min-h-0 overflow-auto" aria-label="Result"><Head right={`SQL ran in ${cur.ms} ms`}>{rule.plain}</Head>
        <div className="border-b border-slate-200 px-5 py-4 text-[15px]"><p>{cur.error ?? (cur.told ? cur.told.text || cur.told.note : "AI is putting this into words…")}</p>{cur.told?.text && <p className="mt-1 text-sm text-slate-500">Written by AI. {cur.told.note} <button className={link} onClick={() => setSent(!sent)}>{sent ? "Hide" : "What it was sent"}</button></p>}{sent && <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-3 font-mono text-[12px]">{cur.told?.sent}</pre>}</div>
        {rows.length ? <table className="tabular w-full text-sm"><thead><tr className="text-left text-slate-500">{["What", "Asked", "Offered", "Result"].map((h) => <th key={h} className="border-b border-slate-200 py-2 pr-3 font-normal first:pl-5">{h}</th>)}</tr></thead><tbody>{rows.map((r) => <tr key={r.subject} onClick={() => setRow(r.subject)} className={cx("cursor-pointer border-b border-slate-100 align-top", r === sel ? "bg-amber-100" : "hover:bg-slate-50")}><td className="py-2 pl-5 pr-3"><button className="text-left">{r.name}</button></td><td className="py-2 pr-3">{show(r.asked)}</td><td className="py-2 pr-3">{show(r.offered)}</td><td className="py-2 pr-3"><Verdict r={r.result} /></td></tr>)}</tbody></table> : <p className="p-5 text-[15px] text-slate-500">The rule applies to nothing in this quote.</p>}
      </section>
      <section className="min-h-0 overflow-auto border-l border-slate-200" aria-label="Why"><Head>Why, and where it comes from</Head>
        <dl className="space-y-5 px-5 py-4 text-[15px] [&_dt]:mb-1 [&_dt]:text-sm [&_dt]:text-slate-500">
          <div><dt>You asked, in the RFx</dt><dd>“{rule.quote}”</dd></div>
          {sel && <div><dt>They wrote, in {v.run?.file}</dt><dd>{sel.quote ? `“${sel.quote}”` : "Nothing about this."}</dd></div>}
          <div><dt>How the check decides</dt><dd>{rule.reason}</dd></div>
          <div><dt>The SQL that ran, checked by Gemini and ChatGPT with {rule.tests.length} tests</dt><dd className="rounded-lg bg-slate-50 p-3"><Sql>{rule.sql}</Sql></dd></div>
          <div><button className={btn2} onClick={() => navigator.clipboard.writeText(rule.sql)}>Copy the SQL</button></div>
        </dl>
      </section>
    </div>
  );
}

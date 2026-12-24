"use client";
import { Check } from "lucide-react";
import type { FlowView } from "@/app/api/flow/route";
import { Sql } from "@/app/rules/Bits";
import { Ask, Drop, More, Reading, Steps, Table, fileUrl, type Post } from "./Bits";
export function Rfx({ v, post }: { v: FlowView; post: Post }) {
  const d = v.rfx; if (!d) return <Drop title="Add your RFx" kind="rfx" post={post} />;
  const T = v.tables, ready = d.state === "done", rules = T.rfx_rules, qs = v.questions.filter((q) => q.key.startsWith("rfx:") || /^rule:\d+$/.test(q.key));
  return <div className="space-y-8">
    <div className="flex flex-wrap items-center justify-between gap-3 text-[15px]"><a href={fileUrl(d.file)} target="_blank" rel="noreferrer" className="underline underline-offset-4">{d.name}</a>
      {d.state === "failed" ? <span className="text-red-700">{d.error} <button className="underline underline-offset-4" onClick={() => void post({ do: "again", id: d.id })}>Try again</button></span> : ready && !v.checking ? <span className="inline-flex items-center gap-1.5 text-emerald-700"><Check className="h-4 w-4" aria-hidden />{T.rfx_items.length} items and {rules.length} rules saved</span> : <Reading d={d} />}</div>
    {d.state === "failed" && <Drop title="Add your RFx" kind="rfx" post={post} />}
    {(ready || T.rfx_items.length > 0) && <><Ask list={qs} post={post} />
      <Table rows={T.rfx_items} cols={["item_code", "name", "spec", "qty", "unit", "last_price"]} names={{ item_code: "Code", name: "Item", spec: "Spec", qty: "Quantity", unit: "Unit", last_price: "Last price ₹" }} /></>}
    <div>
      {rules.length > 0 && <More title="Rules" right={rules.length}><ul className="space-y-1">{rules.map((r) => { const c = v.checks.find((x) => x.rule_no === r.rule_no); return <li key={String(r.rule_no)} className="border-b border-slate-100 py-3 text-[15px] last:border-0"><p>{r.rule}</p><p className="mt-1 text-sm text-slate-500">{r.strength === "must" ? "Must" : "Preferred"} · {r.about === "none" ? "Cannot be checked from a quote" : c?.busy || !c ? "Writing the check" : c.unclear ? "Waits for your answer" : c.failed ? c.failed : `${c.agreed.join(", ")} wrote the same check. ${c.cases} test cases`}</p>{c?.sql && <details className="mt-2 text-sm"><summary className="cursor-pointer text-slate-500">SQL</summary><div className="mt-2 rounded-lg bg-slate-50 p-4"><Sql>{c.sql}</Sql></div></details>}</li>; })}</ul></More>}
      {T.rfx_terms.length + T.fx_rates.length > 0 && <More title="Terms" right={T.rfx_terms.length + T.fx_rates.length}><div className="space-y-3"><Table rows={T.rfx_terms} cols={["name", "value"]} />{T.fx_rates.length > 0 && <Table rows={T.fx_rates} cols={["currency", "inr"]} names={{ inr: "₹ for one" }} />}</div></More>}
      <More key={d.state} title="How was this checked?" right={ready ? `${d.agreed} values agree${d.fixed ? `, ${d.fixed} settled by the judges` : ""}` : undefined} open={!ready}><Steps d={d} /></More>
    </div>
  </div>;
}

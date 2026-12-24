"use client";
import { useState } from "react";
import { KG_DEFINITIONS, KG_DOCUMENTS, KG_RULES, VENDORS } from "@/data/company-seed";
import { when } from "@/lib/format";
import { useWorkspace } from "@/lib/store";
import { Badge, Card, Empty, Tabs } from "./ui";

type Tab = "rules" | "definitions" | "documents";

export function RulesPanel() {
  const [tab, setTab] = useState<Tab>("rules");
  return (
    <div className="space-y-5">
      <p className="text-sm text-slate-600">The AI reads messy quotes; these rules decide what counts. Every number in the app cites one of them, and anything that breaks a rule waits for a buyer.</p>
      <Card>
        <Tabs<Tab> value={tab} onChange={setTab} tabs={[{ id: "rules", label: `Rules (${KG_RULES.length})` }, { id: "definitions", label: `Definitions (${KG_DEFINITIONS.length})` }, { id: "documents", label: `Documents (${KG_DOCUMENTS.length})` }]} />
        <div className="mt-3">
          {tab === "rules" && (
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-slate-500"><th className="w-36 py-2">Rule</th><th className="w-40">Category</th><th>What it enforces</th><th className="w-44">How</th></tr></thead>
              <tbody>
                {KG_RULES.map((r) => (
                  <tr key={r.rule_id} className="border-t border-slate-100 align-top">
                    <td className="py-2.5 font-mono text-xs text-indigo-700">{r.rule_id}</td>
                    <td className="py-2.5"><Badge>{r.category}</Badge></td>
                    <td className="py-2.5 pr-4 text-slate-800">{r.summary}</td>
                    <td className="py-2.5 pr-4 text-xs text-slate-600">{r.enforcement}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {tab === "definitions" && (
            <div className="divide-y divide-slate-100">
              {KG_DEFINITIONS.map((d) => (
                <div key={d.def_id} className="py-3">
                  <div className="flex items-center gap-2"><span className="font-mono text-xs text-indigo-700">{d.def_id}</span><span className="text-sm font-semibold text-slate-900">{d.name}</span></div>
                  <div className="mt-1.5 rounded bg-slate-50 px-3 py-2 font-mono text-xs text-slate-800">{d.formula}</div>
                  <div className="mt-1 text-xs text-slate-600">{d.description}</div>
                </div>
              ))}
            </div>
          )}
          {tab === "documents" && (
            <div className="grid grid-cols-2 gap-3">
              {KG_DOCUMENTS.map((d) => (
                <div key={d.doc_id} className="rounded-md border border-slate-200 p-3">
                  <div className="flex items-center justify-between"><span className="font-mono text-xs text-indigo-700">{d.doc_id}</span><Badge>{d.doc_type} · {d.version}</Badge></div>
                  <div className="mt-1 text-sm font-semibold text-slate-900">{d.title}</div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">{d.excerpt}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </Card>

      <Card title="Vendor master" subtitle="Where each vendor actually answers — this decides the channel">
        <table className="w-full text-sm">
          <thead><tr className="text-left text-xs text-slate-500"><th className="py-1.5">Vendor</th><th>City</th><th>Distance</th><th>Preferred channel</th><th>Q4 FY26</th><th>Quality score</th></tr></thead>
          <tbody>
            {VENDORS.map((v) => (
              <tr key={v.vendor_id} className="border-t border-slate-100">
                <td className="py-2 font-medium text-slate-900">{v.vendor_name}</td>
                <td className="text-slate-600">{v.city}</td>
                <td className="tabular text-slate-600">{v.distance_km} km</td>
                <td className="text-slate-600">{v.channel_label}</td>
                <td>{v.q4_participation === "QUOTED" ? <Badge tone="good">Quoted</Badge> : v.q4_participation === "NO_RESPONSE" ? <Badge tone="warn">Invited, no reply</Badge> : <Badge>Not reachable by email</Badge>}</td>
                <td className="tabular">{v.quality_score}/100 {v.knockout_failed && <Badge tone="bad" className="ml-1">Knockout failed</Badge>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

export function AuditLog() {
  const { audit } = useWorkspace();
  if (!audit.length) return <Empty>No events yet.</Empty>;
  return (
    <table className="w-full text-xs">
      <thead><tr className="text-left text-slate-500"><th className="py-1.5">When</th><th>Who</th><th>What</th><th>On</th><th>Details</th></tr></thead>
      <tbody>
        {audit.slice(0, 200).map((a) => (
          <tr key={a.event_id} className="border-t border-slate-100">
            <td className="py-1 text-slate-500">{when(a.timestamp)}</td><td>{a.actor}</td><td className="font-medium">{a.action}</td><td className="font-mono text-slate-500">{a.entity_id}</td><td className="max-w-md truncate text-slate-500" title={a.details_json}>{a.details_json}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

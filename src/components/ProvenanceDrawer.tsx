"use client";
import { useState } from "react";
import { ChevronDown, ChevronRight, ExternalLink } from "lucide-react";
import { SKU_BY_ID, VENDOR_BY_ID } from "@/data/company-seed";
import { FLAG_LABEL } from "@/lib/kg";
import { rate, pct, when } from "@/lib/format";
import { round2 } from "@/lib/normalize";
import { useWorkspace } from "@/lib/store";
import type { BuyerAction } from "@/lib/types";
import { Button, Citations, Drawer } from "./ui";

export function ProvenanceDrawer({ target, onClose }: { target: { sku_id: string; vendor_id: string } | null; onClose: () => void }) {
  if (!target) return null;
  return <Body key={`${target.vendor_id}${target.sku_id}`} target={target} onClose={onClose} />;
}

function Body({ target, onClose }: { target: { sku_id: string; vendor_id: string }; onClose: () => void }) {
  const { derived, approvals, act } = useWorkspace();
  const [reason, setReason] = useState("");
  const [value, setValue] = useState("");
  const [more, setMore] = useState(false);
  const l = derived.lines.find((x) => x.sku_id === target.sku_id && x.vendor_id === target.vendor_id);
  const sku = SKU_BY_ID.get(target.sku_id)!;
  const v = VENDOR_BY_ID.get(target.vendor_id)!;
  if (!l) return null;
  const history = approvals.filter((a) => a.sku_id === l.sku_id && a.vendor_id === l.vendor_id);
  const factor = l.base_inr_per_box != null && l.raw_quoted_value ? l.base_inr_per_box / l.raw_quoted_value : null;
  const landedFor = (raw: number) => (factor == null ? null : round2(raw * factor + l.stereo_amortized_inr + l.freight_inr_per_box));
  const doAct = (action: BuyerAction, why: string, nv?: number) => { act([l], action, reason.trim() || why, nv); setReason(""); setValue(""); };
  const decided = l.status === "BUYER_APPROVED" || l.status === "BUYER_OVERRIDDEN" || l.status === "DISQUALIFIED";
  const canApprove = l.is_quoted && l.flags.length > 0 && l.status !== "SPEC_DEVIATION" && !decided;
  const sum: [string, string][] = [
    ["Box", rate(l.base_inr_per_box)],
    ...(l.stereo_amortized_inr ? [["Plate and die fee, spread over the quarter", rate(l.stereo_amortized_inr)] as [string, string]] : []),
    ["Freight", l.freight_inr_per_box ? rate(l.freight_inr_per_box) : "Included"],
  ];

  return (
    <Drawer open onClose={onClose} title={v.vendor_name}>
      <div className="space-y-8 text-base">
        <div>
          <h3 className="text-2xl font-semibold tracking-tight text-slate-900">{sku.product_name}</h3>
          <div className="mt-1 text-slate-500">{l.is_quoted ? <><b className="tabular text-slate-900">{rate(l.effective_landed_inr)}</b> a box, delivered. Last quarter: <span className="tabular">{rate(sku.q4_baseline_inr)}</span>.</> : "This vendor did not quote this item."}</div>
        </div>

        <section>
          <h4 className="text-sm text-slate-500">They wrote</h4>
          <p className="mt-1 text-slate-900">“{l.source_excerpt}”</p>
          <a href={`/sample-quotes/${v.sample_file}`} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1.5 text-sm text-slate-600 underline underline-offset-4">See the original ({l.source_location})<ExternalLink className="h-3.5 w-3.5" /></a>
        </section>

        {l.is_quoted && (
          <section>
            <h4 className="text-sm text-slate-500">How we got the price</h4>
            <table className="mt-1 w-full">
              <tbody>
                {sum.map(([k, val]) => <tr key={k} className="border-b border-slate-100"><td className="py-2 text-slate-700">{k}</td><td className="tabular text-right">{val}</td></tr>)}
                <tr className="font-semibold"><td className="py-2">Delivered</td><td className="tabular text-right">{rate(l.effective_landed_inr)}</td></tr>
              </tbody>
            </table>
          </section>
        )}

        {l.flags.length > 0 && (
          <section className="rounded-xl bg-amber-50 px-5 py-4">
            <h4 className="text-sm text-amber-900">{decided ? "We had asked you about this" : "Please check"}</h4>
            <ul className="mt-1 text-slate-900">{l.flags.map((f) => <li key={f}>{FLAG_LABEL[f]}</li>)}</ul>
            {!!l.alternative_readings?.length && !decided && (
              <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">It could also say
                {l.alternative_readings.map((a) => <Button key={a} size="sm" disabled={landedFor(a) == null} onClick={() => { const nv = landedFor(a); if (nv != null) doAct("OVERRIDE_RATE", `Buyer confirmed reading ${a} from source`, nv); }}>{a}</Button>)}
              </div>
            )}
          </section>
        )}

        {canApprove && <Button variant="primary" onClick={() => doAct("APPROVE", "Checked against source")}>Looks right</Button>}

        <section className="border-t border-slate-200 pt-4">
          <button onClick={() => setMore((m) => !m)} aria-expanded={more} className="flex items-center gap-1.5 text-sm text-slate-600">{more ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}Change this price, or see the full working</button>
          {more && (
            <div className="mt-5 space-y-6 text-sm">
              <div className="space-y-3">
                <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Your reason (we keep a record)" className="h-10 w-full rounded-lg border border-slate-300 px-3" />
                {l.is_quoted && (
                  <div className="flex items-center gap-2">
                    <input value={value} onChange={(e) => setValue(e.target.value)} placeholder="₹ a box" className="tabular h-8 w-24 rounded-lg border border-slate-300 px-3" />
                    <Button size="sm" disabled={!Number(value)} onClick={() => doAct("OVERRIDE_RATE", "Buyer override of landed rate", Number(value))}>Set delivered price</Button>
                    <Button size="sm" disabled={value === "" || isNaN(Number(value))} onClick={() => doAct("UPDATE_FREIGHT", "Vendor confirmed freight", Number(value))}>Set freight</Button>
                  </div>
                )}
                <div className="flex gap-2">
                  {l.status === "SPEC_DEVIATION" && <Button size="sm" onClick={() => doAct("WAIVE_SPEC", "QA waiver on board grade")}>Accept the weaker board (needs QA)</Button>}
                  <Button size="sm" variant="danger" onClick={() => doAct("DISQUALIFY", "Disqualified by buyer")}>Rule out this price</Button>
                </div>
              </div>
              <div className="space-y-1.5 text-slate-600">
                <div className="rounded-lg bg-slate-50 p-3 font-mono text-xs text-slate-900">{l.normalization_formula}</div>
                <div>How sure we are of the reading: {Math.round(l.confidence * 100)}%</div>
                <div>Change from last quarter: {pct(l.vs_q4_delta_pct, 1, true)}{l.is_spec_upgrade ? " (we asked for stronger board this time)" : ""}</div>
                <div>Middle price from other vendors: {rate(l.peer_median_inr)}</div>
                <div>Board: {sku.ply}-ply BF-{sku.required_bf} needed{l.extracted_bf != null ? `, BF-${l.extracted_bf} offered` : ", grade not stated by the vendor"}</div>
                <div>Rules used: <Citations ids={l.kg_rules_applied} /></div>
              </div>
            </div>
          )}
          {history.length > 0 && <ul className="mt-4 space-y-1 text-sm text-slate-600">{history.map((a) => <li key={a.approval_id}>{a.reason}{a.new_value != null ? ` (${rate(a.new_value)})` : ""}, {when(a.created_at)}</li>)}</ul>}
        </section>
      </div>
    </Drawer>
  );
}

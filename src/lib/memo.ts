// CFO / VP Award Justification Memo (RULE-AWARD-03). Built deterministically from engine state —
// every figure comes from the same numbers the buyer sees; AI text appears only as quoted analyst findings.
import { AWARD_MEMO_THRESHOLD_INR, COMPANY_NAME, EVENT_ID, EVENT_NAME, VENDOR_BY_ID } from "@/data/company-seed";
import { crore, inr, lakh, pct } from "./format";
import { FLAG_LABEL, ROOT_CAUSES } from "./kg";
import { OPEN_STATUSES } from "./normalize";
import type { AnalystEntry, Derived, ExtractionRecord } from "./workspace";
import type { BuyerApproval } from "./types";

export function buildMemo(d: Derived, approvals: BuyerApproval[], analyst: AnalystEntry[], extractions: Record<string, ExtractionRecord>): string {
  const sc = Object.fromEntries(d.scenarios.map((s) => [s.key, s]));
  const rec = sc.capped_55_l1_qualified;
  const unc = sc.uncapped_l1_qualified;
  const q4 = sc.q4_baseline;
  const name = (id: string) => VENDOR_BY_ID.get(id)?.vendor_name ?? id;
  const shares = (s: typeof rec) => Object.entries(s.vendor_shares).sort((a, b) => b[1] - a[1]).map(([id, x]) => `${name(id)} ${(x * 100).toFixed(1)}%`).join(", ");
  const open = d.lines.filter((l) => OPEN_STATUSES.includes(l.status));
  const openAwarded = rec.allocations.filter((a) => OPEN_STATUSES.includes(a.status));
  const models = [...new Set(Object.values(extractions).map((e) => e.model))].join(", ");
  const top = [...Object.entries(unc.vendor_shares)].sort((a, b) => b[1] - a[1])[0];

  const L: string[] = [];
  L.push(`# Award Justification Memo — ${EVENT_ID}`);
  L.push(`**${EVENT_NAME}**  `);
  L.push(`To: CFO / VP Procurement · From: East Hub Procurement · ${new Date().toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}  `);
  L.push(`Required because the award exceeds ${crore(AWARD_MEMO_THRESHOLD_INR)} [RULE-AWARD-03]. Illustrative scenario for ${COMPANY_NAME}; all figures synthetic.`);
  L.push("");
  L.push("## Recommendation");
  L.push(`Award line by line to the cheapest quality-cleared vendor, capped at 55% per vendor: **${lakh(rec.net_total_inr)} net per quarter**, saving **${lakh(rec.savings_vs_q4_inr)} (${pct(rec.savings_vs_q4_pct, 2)})** against Q4 FY26 rates on the same spec.`);
  L.push(`- Split: ${shares(rec)}.`);
  if (rec.rebate_inr > 0) L.push(`- Includes a conditional volume rebate of ${lakh(rec.rebate_inr)}; the threshold is still met under the cap [RULE-NORM-05].`);
  L.push(`- Only quality-cleared vendors win lines (score ≥ 75, no knockout) [RULE-AWARD-02].`);
  L.push("");
  L.push("## Options considered");
  L.push("| Option | Net / quarter | Saving vs Q4 | Largest share |");
  L.push("|---|---|---|---|");
  for (const s of d.scenarios) {
    const big = Object.entries(s.vendor_shares).sort((a, b) => b[1] - a[1])[0];
    L.push(`| ${s.label} | ${lakh(s.net_total_inr)} | ${s.key === "q4_baseline" ? "—" : `${lakh(s.savings_vs_q4_inr)} (${pct(s.savings_vs_q4_pct, 2)})`} | ${big ? `${VENDOR_BY_ID.get(big[0])?.short_name} ${(big[1] * 100).toFixed(1)}%` : "—"} |`);
  }
  L.push("");
  L.push("## Why not the cheapest uncapped split");
  L.push(`Uncapped, ${name(top[0])} would take ${(top[1] * 100).toFixed(1)}% of spend, above the 55% concentration cap [RULE-AWARD-01]. Holding the cap costs ${inr(rec.net_total_inr - unc.net_total_inr)} per quarter (${lakh(unc.net_total_inr)} → ${lakh(rec.net_total_inr)}) and keeps a second supplier qualified for the festive ramp.`);
  L.push("");
  L.push("## Vendor ranking (full 30-line basket, landed ₹/box at the gate)");
  for (const s of d.summaries) L.push(`${s.rank}. ${s.vendor_name} — ${lakh(s.full_basket_total_inr)}${s.qualified ? "" : " (not quality-cleared)"}; ${s.valid_lines}/30 valid lines`);
  L.push("");
  L.push("## How far the numbers can be trusted");
  L.push(`- Every quote was read by Claude (${models || "n/a"}) from the vendor's own file and converted by fixed rules: unit conversions, treasury FX ₹86.40/USD, freight benchmarks, stereo amortisation [RULE-NORM-01..05].`);
  L.push(`- ${open.length} line(s) still await a buyer decision; ${openAwarded.length} of them sit inside the recommended award.`);
  for (const c of ROOT_CAUSES) {
    const n = open.filter((l) => l.flags.includes(c.flag)).length;
    if (n) L.push(`  - ${FLAG_LABEL[c.flag]}: ${n}`);
  }
  L.push(`- Buyer decisions recorded: ${approvals.length} (approvals, overrides, waivers), each in the audit log with a reason.`);
  L.push(`- Q4 baseline for comparison: ${lakh(q4.net_total_inr)} (Rusk and Cake Slice lines at the old BF-18 spec; Q1 requires BF-22 [RULE-SPEC-01]).`);
  if (analyst.length) {
    L.push("");
    L.push("## Analyst findings (Claude, from SQL run on this event's data)");
    for (const a of analyst.slice(0, 7)) if (a.synthesis) L.push(`- **${a.question}** — ${a.synthesis.headline}`);
  }
  if (approvals.length) {
    L.push("");
    L.push("## Buyer decisions");
    for (const a of approvals.slice(0, 40)) L.push(`- ${a.action} · ${name(a.vendor_id)} · ${a.sku_id}${a.new_value != null ? ` → ₹${a.new_value.toFixed(2)}` : ""} — ${a.reason}`);
  }
  L.push("");
  L.push("Approval: ____________________ (CFO)    ____________________ (VP Procurement)");
  return L.join("\n");
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const inline = (s: string) => esc(s).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/\[((?:RULE|DOC|DEF)-[^\]]+)\]/g, '<code class="cite">$1</code>');

/** Tiny markdown → HTML for the memo's own subset (headings, bullets, numbered, tables, bold). */
export function memoHtml(md: string): string {
  const out: string[] = [];
  const lines = md.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (l.startsWith("# ")) out.push(`<h1>${inline(l.slice(2))}</h1>`);
    else if (l.startsWith("## ")) out.push(`<h2>${inline(l.slice(3))}</h2>`);
    else if (l.startsWith("|")) {
      const rows: string[][] = [];
      while (i < lines.length && lines[i].startsWith("|")) { if (!/^\|[-| ]+\|$/.test(lines[i])) rows.push(lines[i].split("|").slice(1, -1).map((c) => c.trim())); i++; }
      i--;
      out.push(`<table><thead><tr>${rows[0].map((c) => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>${rows.slice(1).map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`);
    } else if (/^\s*- /.test(l)) out.push(`<li class="${l.startsWith("  ") ? "sub" : ""}">${inline(l.replace(/^\s*- /, ""))}</li>`);
    else if (/^\d+\. /.test(l)) out.push(`<li class="num">${inline(l)}</li>`);
    else if (l.trim()) out.push(`<p>${inline(l)}</p>`);
  }
  return out.join("\n");
}

export const MEMO_CSS = `
h1{font-size:22px;font-weight:600;margin:0 0 6px}h2{font-size:16px;font-weight:600;margin:22px 0 6px;color:#1b1b1f}
p,li{font-size:14px;line-height:1.55;color:#1e293b;margin:3px 0}li{margin-left:18px}li.sub{margin-left:36px;list-style:circle}li.num{list-style:none;margin-left:0}
table{border-collapse:collapse;width:100%;font-size:13.5px;margin:6px 0}th,td{border-bottom:1px solid #e2e8f0;padding:4px 6px;text-align:left}th{color:#64748b;font-weight:600}
code.cite{font-size:10.5px;color:#94a3b8}`;

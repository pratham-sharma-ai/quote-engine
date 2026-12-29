// MCP server: lets a buyer work on the live RFx event from the AI tool they already use
// (Claude, ChatGPT, Gemini, Copilot…). Same engine, same trust gate, same audit log as the web UI.
// Run: npx tsx mcp/server.ts   (stdio transport)
import path from "node:path";
import initSqlJs, { type Database } from "sql.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { EVENT_ID, EVENT_NAME, SKU_BY_ID, VENDORS } from "../src/data/company-seed";
import { ANALYST_GLOSSARY } from "../src/lib/ai/tasks";
import { buildDatabase, runReadOnly } from "../src/lib/db-hydrate";
import { DB_SCHEMA } from "../src/lib/db-schema";
import { lakh, pct, rate } from "../src/lib/format";
import { FLAG_LABEL, ROOT_CAUSES } from "../src/lib/kg";
import { buildMemo } from "../src/lib/memo";
import { OPEN_STATUSES } from "../src/lib/normalize";
import type { BuyerAction, FlagCode, NormalizedLine } from "../src/lib/types";
import { readWorkspace, writeWorkspace } from "../src/lib/workspace-file";
import { applyDecision, checkDecision, deriveWorkspace, makeAudit, snapshotState, type Persisted } from "../src/lib/workspace";

const ROOT = path.resolve(__dirname, "..");
const ACTOR = "Buyer via AI assistant (MCP)";
const text = (t: string) => ({ content: [{ type: "text" as const, text: t }] });
const fail = (t: string) => ({ content: [{ type: "text" as const, text: t }], isError: true });

function load(): { state: Persisted; note: string } {
  const w = readWorkspace(ROOT);
  if (w) return { state: { ...snapshotState(), ...w.state }, note: "" };
  return { state: snapshotState(), note: "(No live workspace yet — showing the captured demo run.)\n" };
}
function save(state: Persisted) {
  return writeWorkspace(state, "Claude via MCP", ROOT);
}
function vendorId(q: string): string | null {
  const s = q.trim().toLowerCase();
  const v = VENDORS.find((x) => x.vendor_id.toLowerCase() === s || x.short_name.toLowerCase() === s || x.vendor_name.toLowerCase().includes(s));
  return v?.vendor_id ?? null;
}
const vname = (id: string) => VENDORS.find((v) => v.vendor_id === id)?.vendor_name ?? id;
const product = (sku: string) => SKU_BY_ID.get(sku)?.product_name ?? sku;
const lineRow = (l: NormalizedLine) =>
  `- ${l.sku_id} ${product(l.sku_id)} · ${vname(l.vendor_id)} · quoted ${l.raw_quoted_value ?? "—"} ${l.raw_uom} → landed ${rate(l.effective_landed_inr)} (${pct(l.vs_q4_delta_pct, 1, true)} vs Q4) · ${l.status} · ${l.flags.map((f) => FLAG_LABEL[f]).join(", ") || "no flags"}`;

let SQL: Awaited<ReturnType<typeof initSqlJs>> | null = null;
async function db(state: Persisted): Promise<Database> {
  SQL ??= await initSqlJs({ locateFile: (f) => path.join(ROOT, "node_modules", "sql.js", "dist", f) });
  const d = deriveWorkspace(state.extractions, state.approvals, state.qualityDecisions);
  return buildDatabase(SQL, { lines: d.lines, approvals: state.approvals, audit: state.audit, terms: d.terms, quality: d.quality, qualityDecisions: state.qualityDecisions });
}

const server = new McpServer({ name: "quote-engine", version: "0.1.0" }, {
  instructions:
    `Live sourcing event ${EVENT_ID} (${EVENT_NAME}) for Company A — illustrative, all data synthetic. ` +
    "Every price is normalized by a deterministic engine to landed ₹/box; a trust gate flags anything doubtful for a buyer. " +
    "Start with event_summary. Cite rule IDs and line IDs when you answer. Never claim a line is approved unless decide returned success. " +
    "Write tools (decide, record_vendor_update) need confirm=true; call them first with confirm=false to preview, and ask the user before confirming.",
});

server.registerTool("event_summary", {
  title: "Event summary",
  description: "Ranking (cheapest full basket first), recommended award, other award options and the open buyer decisions grouped by reason.",
  annotations: { readOnlyHint: true },
}, async () => {
  const { state, note } = load();
  const d = deriveWorkspace(state.extractions, state.approvals, state.qualityDecisions);
  if (!d.extractedVendorIds.length) return text(note + "No vendor quotes have been read yet.");
  const q4 = d.scenarios.find((s) => s.key === "q4_baseline")!;
  const rec = d.scenarios.find((s) => s.key === "capped_55_l1_qualified")!;
  const open = d.lines.filter((l) => OPEN_STATUSES.includes(l.status));
  const out = [
    note + `# ${EVENT_ID} — ${d.extractedVendorIds.length}/5 quotes read, ${open.length} open decisions, ${state.approvals.length} buyer decisions so far`,
    "", "## Ranking (full 30-item basket, landed ₹/box at the gate)",
    ...d.summaries.map((s) => `${s.rank}. ${s.vendor_name} — ${lakh(s.full_basket_total_inr)} (${pct(((s.full_basket_total_inr - q4.net_total_inr) / q4.net_total_inr) * 100, 1, true)} vs Q4) · ${s.qualified ? "quality-cleared" : "FAILED quality check"} · ${s.valid_lines}/30 usable · ${s.open_flags} open`),
    "", "## Award options",
    ...d.scenarios.map((s) => `- ${s.label}: ${lakh(s.net_total_inr)}${s.key === "q4_baseline" ? "" : `, saves ${lakh(s.savings_vs_q4_inr)} (${pct(s.savings_vs_q4_pct, 2)})`}; shares ${Object.entries(s.vendor_shares).map(([id, x]) => `${VENDORS.find((v) => v.vendor_id === id)?.short_name} ${(x * 100).toFixed(1)}%`).join(", ")}`),
    `Recommended: the 55%-capped split (${lakh(rec.net_total_inr)}) [RULE-AWARD-01]. ${rec.unreviewed_lines} awarded lines still need review.`,
    "", "## Open decisions by reason",
    ...ROOT_CAUSES.map((c) => {
      const ls = open.filter((l) => (ROOT_CAUSES.find((x) => l.flags.includes(x.flag)) ?? ROOT_CAUSES[ROOT_CAUSES.length - 1]).flag === c.flag);
      return ls.length ? `- ${c.flag} — ${c.title}: ${ls.length} lines (${[...new Set(ls.map((l) => VENDORS.find((v) => v.vendor_id === l.vendor_id)?.short_name))].join(", ")})${c.batchSafe ? " · can be approved as a group" : " · review individually"} [${c.rule}]` : null;
    }).filter(Boolean) as string[],
  ];
  return text(out.join("\n"));
});

const FlagEnum = z.enum(["LOW_CONFIDENCE", "PRICE_OUTLIER_VS_Q4", "PRICE_OUTLIER_VS_PEER_MEDIAN", "FX_CONVERSION", "BUNDLE_CONVERSION", "HISTORICAL_FALLBACK", "INFERRED_FREIGHT", "SPEC_DEVIATION", "MISSING_LINE"]);

server.registerTool("list_open_decisions", {
  title: "List open decisions",
  description: "Lines waiting for a buyer, optionally filtered by vendor (name or id) and/or flag.",
  inputSchema: { vendor: z.string().optional(), flag: FlagEnum.optional() },
  annotations: { readOnlyHint: true },
}, async ({ vendor, flag }) => {
  const { state, note } = load();
  const d = deriveWorkspace(state.extractions, state.approvals, state.qualityDecisions);
  const vid = vendor ? vendorId(vendor) : null;
  if (vendor && !vid) return fail(`Unknown vendor "${vendor}". Vendors: ${VENDORS.map((v) => v.short_name).join(", ")}`);
  const ls = d.lines.filter((l) => OPEN_STATUSES.includes(l.status) && (!vid || l.vendor_id === vid) && (!flag || l.flags.includes(flag as FlagCode)));
  return text(note + `${ls.length} open line(s):\n` + ls.map(lineRow).join("\n"));
});

server.registerTool("explain_line", {
  title: "Explain a line",
  description: "Full provenance of one vendor's price for one item: what the vendor wrote, where, how it was converted, flags and buyer history.",
  inputSchema: { sku_id: z.string().describe("e.g. CA-COR-006"), vendor: z.string() },
  annotations: { readOnlyHint: true },
}, async ({ sku_id, vendor }) => {
  const { state } = load();
  const vid = vendorId(vendor);
  const d = deriveWorkspace(state.extractions, state.approvals, state.qualityDecisions);
  const l = d.lines.find((x) => x.sku_id === sku_id.toUpperCase() && x.vendor_id === vid);
  if (!l) return fail("Line not found. Use list_open_decisions to see valid sku_id / vendor pairs.");
  const sku = SKU_BY_ID.get(l.sku_id)!;
  const hist = state.approvals.filter((a) => a.sku_id === l.sku_id && a.vendor_id === l.vendor_id);
  return text([
    `${l.sku_id} ${sku.product_name} — ${vname(l.vendor_id)} — ${l.status}`,
    `Vendor wrote: ${l.raw_quoted_value ?? "—"} ${l.raw_uom} (${l.raw_currency}); confidence ${l.confidence}${l.alternative_readings?.length ? `; other readings ${l.alternative_readings.join(" / ")}` : ""}`,
    `Source: ${l.source_file} · ${l.source_location} · "${l.source_excerpt}"`,
    `Conversion: ${l.normalization_formula}`,
    `Landed ${rate(l.effective_landed_inr)} = base ${rate(l.base_inr_per_box)} + plate fee ${rate(l.stereo_amortized_inr)} + freight ${rate(l.freight_inr_per_box)}`,
    `Q4 rate ${rate(sku.q4_baseline_inr)} (BF-${sku.q4_spec_bf}) → ${pct(l.vs_q4_delta_pct, 1, true)}; other vendors' median ${rate(l.peer_median_inr)}; required BF-${sku.required_bf}${l.extracted_bf ? `, quoted BF-${l.extracted_bf}` : ""}`,
    `Flags: ${l.flags.join(", ") || "none"} · Rules: ${l.kg_rules_applied.join(", ")}`,
    hist.length ? `Buyer history: ${hist.map((a) => `${a.action}${a.new_value != null ? ` ₹${a.new_value}` : ""} by ${a.actor} — ${a.reason}`).join("; ")}` : "No buyer decisions yet.",
  ].join("\n"));
});

server.registerTool("vendor_quote", {
  title: "Vendor quote",
  description: "One vendor's quote: channel, terms read from their document (freight, credit, surcharges, rebates), fine print, follow-up drafted and coverage.",
  inputSchema: { vendor: z.string() },
  annotations: { readOnlyHint: true },
}, async ({ vendor }) => {
  const { state } = load();
  const vid = vendorId(vendor);
  if (!vid) return fail(`Unknown vendor "${vendor}".`);
  const rec = state.extractions[vid];
  if (!rec) return text(`${VENDORS.find((x) => x.vendor_id === vid)!.vendor_name}: quote not read yet.`);
  const t = rec.extraction.terms;
  const d = deriveWorkspace(state.extractions, state.approvals, state.qualityDecisions);
  const v = d.ctx.vendors.get(vid)!;
  const mine = d.lines.filter((l) => l.vendor_id === vid);
  const draft = state.drafts[vid]?.draft;
  return text([
    `${v.vendor_name} (${v.city}, ${v.distance_km} km) · channel ${v.channel_label} · quality ${v.quality_score}/100${v.knockout_failed ? " · FAILED knockout" : ""}`,
    `Document: ${rec.extraction.document_summary} (read by ${rec.model}, ${rec.source === "live" ? "live" : "captured run"})`,
    `Coverage: ${mine.filter((l) => l.is_quoted).length}/30 quoted, ${mine.filter((l) => OPEN_STATUSES.includes(l.status)).length} open`,
    `Terms: freight ${t.freight_basis} ("${t.freight_note}"); credit ${t.payment_days ?? "?"} days; Plant 2 surcharge ${t.plant2_surcharge_inr_per_box ?? "none"}; plate fee/SKU ${t.stereo_fee_per_sku_inr ?? "none"}; rebate ${t.rebate_pct ?? "none"}%${t.rebate_threshold_inr ? ` above ₹${t.rebate_threshold_inr.toLocaleString("en-IN")}` : ""}`,
    ...(rec.quality ? ["Questionnaire:", ...rec.quality.answers.map((a) => `- ${a.q_id} ${a.status}: ${a.answer} (${a.source_file})`)] : []),
    rec.extraction.footnotes.length ? `Fine print:\n${rec.extraction.footnotes.map((f) => `- ${f.text} (${f.location})`).join("\n")}` : "No fine print.",
    draft ? `Follow-up drafted (${draft.channel}):\n${draft.message}` : "No follow-up drafted.",
  ].join("\n"));
});

server.registerTool("decide", {
  title: "Record a buyer decision",
  description:
    "Approve, override, set freight, waive spec or disqualify lines. Same trust gate as the web app: spec deviations can't be approved, " +
    "and group approval (by flag) is only allowed for formula conversions (FX_CONVERSION, BUNDLE_CONVERSION, INFERRED_FREIGHT). " +
    "Call with confirm=false to preview; confirm=true writes it to the audit log and updates the web app.",
  inputSchema: {
    action: z.enum(["APPROVE", "OVERRIDE_RATE", "UPDATE_FREIGHT", "WAIVE_SPEC", "DISQUALIFY"]),
    reason: z.string().min(3).describe("Goes into the audit log"),
    lines: z.array(z.object({ sku_id: z.string(), vendor: z.string() })).optional().describe("Specific lines"),
    group: z.object({ flag: FlagEnum, vendor: z.string().optional() }).optional().describe("All open lines with this flag (optionally one vendor)"),
    new_value: z.number().optional().describe("₹/box landed (OVERRIDE_RATE) or freight ₹/box (UPDATE_FREIGHT)"),
    confirm: z.boolean().default(false),
  },
}, async ({ action, reason, lines, group, new_value, confirm }) => {
  const { state } = load();
  const d = deriveWorkspace(state.extractions, state.approvals, state.qualityDecisions);
  let targets: NormalizedLine[] = [];
  const batch = !!group;
  if (group) {
    const vid = group.vendor ? vendorId(group.vendor) : null;
    targets = d.lines.filter((l) => OPEN_STATUSES.includes(l.status) && l.flags.includes(group.flag as FlagCode) && (!vid || l.vendor_id === vid));
  } else if (lines?.length) {
    targets = lines.map((x) => d.lines.find((l) => l.sku_id === x.sku_id.toUpperCase() && l.vendor_id === vendorId(x.vendor))).filter(Boolean) as NormalizedLine[];
    if (targets.length !== lines.length) return fail("Some lines were not found. Check sku_id and vendor.");
  } else return fail("Give either lines or group.");
  if (!targets.length) return text("No open lines match.");
  const refused = targets.map((l) => [l, checkDecision(l, action as BuyerAction, { batch, new_value })] as const).filter(([, r]) => r);
  const ok = targets.filter((l) => !refused.some(([r]) => r === l));
  const summary = [
    `${action} on ${ok.length} line(s)${new_value != null ? ` at ₹${new_value}/box` : ""} — "${reason}"`,
    ...ok.slice(0, 40).map(lineRow),
    refused.length ? `\nRefused by the trust gate (${refused.length}):\n${refused.map(([l, r]) => `- ${l.sku_id} ${vname(l.vendor_id)}: ${r}`).join("\n")}` : "",
  ].join("\n");
  if (!confirm || !ok.length) return text(`PREVIEW — nothing written.\n${summary}\n\nCall again with confirm=true to record it.`);
  const next = applyDecision(state, ok, action as BuyerAction, reason, new_value, ACTOR);
  const w = save(next);
  const after = deriveWorkspace(next.extractions, next.approvals, next.qualityDecisions);
  const rec = after.scenarios.find((s) => s.key === "capped_55_l1_qualified");
  return text(`RECORDED (workspace v${w.version}). ${summary}\n\nOpen decisions now: ${after.queue.open}. Recommended award: ${rec ? lakh(rec.net_total_inr) : "—"}. The web app updates within 2 seconds.`);
});

server.registerTool("record_vendor_update", {
  title: "Record a vendor's reply",
  description:
    "When a vendor answers (WhatsApp, email, call) and you have read their message, record the corrected prices. " +
    "The engine re-runs conversions and checks. Preview with confirm=false first.",
  inputSchema: {
    vendor: z.string(),
    message_text: z.string().describe("The vendor's message, verbatim"),
    updates: z.array(z.object({
      sku_id: z.string(),
      value: z.number(),
      unit: z.enum(["per_box", "per_100_pcs", "per_bundle_25", "per_kg", "usd_per_1000"]),
      quote: z.string().describe("The words in the message that state this price"),
    })).min(1),
    confirm: z.boolean().default(false),
  },
}, async ({ vendor, message_text, updates, confirm }) => {
  const { state } = load();
  const vid = vendorId(vendor);
  if (!vid || !state.extractions[vid]) return fail("Unknown vendor or quote not read yet.");
  const bad = updates.filter((u) => !SKU_BY_ID.has(u.sku_id.toUpperCase()));
  if (bad.length) return fail(`Unknown sku_id: ${bad.map((b) => b.sku_id).join(", ")}`);
  const rec = state.extractions[vid];
  const before = deriveWorkspace(state.extractions, state.approvals, state.qualityDecisions).lines.filter((l) => l.vendor_id === vid);
  const lines = rec.extraction.lines.map((l) => {
    const u = updates.find((x) => x.sku_id.toUpperCase() === l.sku_id);
    return u ? { ...l, raw_value: u.value, raw_uom: u.unit, raw_currency: u.unit === "usd_per_1000" ? "USD" as const : "INR" as const, confidence: 0.95, alternative_readings: [], source_location: "Vendor reply (recorded via MCP)", source_excerpt: u.quote } : l;
  });
  const next: Persisted = {
    ...state,
    extractions: { ...state.extractions, [vid]: { ...rec, extraction: { ...rec.extraction, lines }, at: new Date().toISOString() } },
    approvals: state.approvals.filter((a) => !(a.vendor_id === vid && updates.some((u) => u.sku_id.toUpperCase() === a.sku_id))),
    replies: { ...state.replies, [vid]: { text: message_text, at: new Date().toISOString(), applied: true, changed: updates.map((u) => `${u.sku_id.toUpperCase()} → ${u.value}`) } },
    audit: [makeAudit("vendor", vid, "REPLY_APPLIED", { via: "MCP", updates }, ACTOR), ...state.audit],
  };
  const after = deriveWorkspace(next.extractions, next.approvals, next.qualityDecisions).lines.filter((l) => l.vendor_id === vid);
  const diff = updates.map((u) => {
    const b = before.find((l) => l.sku_id === u.sku_id.toUpperCase());
    const a = after.find((l) => l.sku_id === u.sku_id.toUpperCase());
    return `- ${u.sku_id.toUpperCase()} ${product(u.sku_id.toUpperCase())}: ${rate(b?.effective_landed_inr)} (${b?.status}) → ${rate(a?.effective_landed_inr)} (${a?.status}${a?.flags.length ? `: ${a.flags.join(", ")}` : ""})`;
  }).join("\n");
  if (!confirm) return text(`PREVIEW — nothing written.\n${diff}\n\nCall again with confirm=true to record it.`);
  const w = save(next);
  return text(`RECORDED (workspace v${w.version}).\n${diff}`);
});

server.registerTool("get_schema", {
  title: "Event database schema",
  description: "SQLite schema and business glossary for query_event.",
  annotations: { readOnlyHint: true },
}, async () => text(`${DB_SCHEMA}\n\n${ANALYST_GLOSSARY}`));

server.registerTool("query_event", {
  title: "Query the event",
  description: "Run ONE read-only SQLite query (SELECT/WITH) on the live event data. Call get_schema first. Returns up to 200 rows.",
  inputSchema: { sql: z.string() },
  annotations: { readOnlyHint: true },
}, async ({ sql }) => {
  const { state } = load();
  const database = await db(state);
  try {
    const r = runReadOnly(database, sql);
    const rows = r.rows.slice(0, 200);
    return text(`${r.rows.length} row(s) in ${r.ms} ms\n| ${r.columns.join(" | ")} |\n|${r.columns.map(() => "---").join("|")}|\n${rows.map((x) => `| ${x.map((v) => (v == null ? "" : String(v))).join(" | ")} |`).join("\n")}`);
  } catch (e) {
    return fail(String(e));
  } finally {
    database.close();
  }
});

server.registerTool("award_memo", {
  title: "CFO award memo",
  description: "The CFO/VP award justification memo (markdown), built from the live numbers and buyer decisions.",
  annotations: { readOnlyHint: true },
}, async () => {
  const { state } = load();
  const d = deriveWorkspace(state.extractions, state.approvals, state.qualityDecisions);
  if (!d.extractedVendorIds.length) return fail("No quotes read yet.");
  return text(buildMemo(d, state.approvals, state.analyst, state.extractions));
});

async function main() {
  await server.connect(new StdioServerTransport());
}
main().catch((e) => { console.error(e); process.exit(1); });

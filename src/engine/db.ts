// Server only. The comparison as SQL tables, rebuilt for every question from the same numbers the screen shows.
import path from "node:path";
import initSqlJs, { type Database } from "sql.js";
import { guardReadOnlySql } from "@/lib/sql-guard";
import { compare, type Comparison } from "./compute";
import type { WhatIf } from "./schemas";
import type { RfxEvent } from "./types";

export interface Table { columns: string[]; rows: (string | number | null)[][] }
const CORE = (x: string) => `CREATE TABLE prices${x} (item_id TEXT, vendor_id TEXT, quoted INTEGER, as_quoted TEXT, quoted_currency TEXT, quoted_per_kg INTEGER, price_before_charges REAL, charges_added REAL, price REAL, spend REAL, can_win INTEGER, open_points TEXT);
CREATE TABLE award${x} (option_key TEXT, item_id TEXT, vendor_id TEXT, price REAL, spend REAL);
CREATE TABLE award_totals${x} (option_key TEXT, label TEXT, total REAL, rebate_included REAL, saving_vs_last_time REAL, saving_pct REAL, items_without_a_vendor INTEGER, note TEXT);
CREATE TABLE award_shares${x} (option_key TEXT, vendor_id TEXT, spend REAL, share_pct REAL, items_won INTEGER);
`;
export const SQL_SCHEMA = `CREATE TABLE items (item_id TEXT, name TEXT, spec TEXT, qty REAL, unit TEXT, site TEXT, last_price REAL, last_spend REAL);
CREATE TABLE vendors (vendor_id TEXT, name TEXT, channel TEXT, replied INTEGER, items_quoted INTEGER, score REAL, failed_reason TEXT, total_all_items REAL, items_filled_in INTEGER, payment_days REAL, quote_valid_until TEXT, rebate_pct REAL, rebate_min_spend REAL);
-- total_all_items: items a vendor skipped or offered wrongly are filled in at the highest rival price
-- price = per unit in buyer currency with every known charge; can_win = 0 if wrong spec, rejected or not comparable; open_points = doubts not settled yet
${CORE("")}CREATE TABLE charges (vendor_id TEXT, label TEXT, kind TEXT, amount REAL, currency TEXT, words TEXT);
CREATE TABLE questions (question_id TEXT, text TEXT, must_pass INTEGER, points REAL);
CREATE TABLE answers (question_id TEXT, vendor_id TEXT, answer TEXT, status TEXT, reason TEXT, file TEXT); -- met | partly | not_met | unsure | no_answer
CREATE TABLE documents (vendor_id TEXT, file TEXT, what TEXT, valid_until TEXT, problem TEXT);
CREATE TABLE checks (title TEXT, detail TEXT, vendor_id TEXT, items_affected INTEGER); -- what the buyer must still settle before awarding
-- Filled only when what_if is set:
${CORE("_if")}`;

function put(db: Database, table: string, rows: Record<string, string | number | null | undefined>[]) {
  if (!rows.length) return;
  const cols = Object.keys(rows[0]), st = db.prepare(`INSERT INTO ${table} (${cols.join(",")}) VALUES (${cols.map(() => "?").join(",")})`);
  for (const r of rows) st.run(cols.map((c) => r[c] ?? null));
  st.free();
}
function core(db: Database, x: string, c: Comparison) {
  put(db, `prices${x}`, c.cells.map((l) => ({ item_id: l.item_id, vendor_id: l.vendor_id, quoted: +l.quoted, as_quoted: l.as_quoted, quoted_currency: l.currency, quoted_per_kg: +l.per_kg, price_before_charges: l.base, charges_added: l.extras, price: l.price, spend: l.spend, can_win: +l.usable, open_points: l.flags.filter((f) => !f.settled).map((f) => f.text).join(" ") || null })));
  put(db, `award${x}`, c.scenarios.flatMap((s) => s.picks.map((p) => ({ option_key: s.key, ...p }))));
  put(db, `award_totals${x}`, c.scenarios.map((s) => ({ option_key: s.key, label: s.label, total: s.net, rebate_included: s.rebate, saving_vs_last_time: s.saving, saving_pct: s.saving_pct, items_without_a_vendor: s.uncovered, note: s.note })));
  put(db, `award_shares${x}`, c.scenarios.flatMap((s) => Object.entries(s.shares).map(([v, share]) => ({ option_key: s.key, vendor_id: v, spend: share * s.gross, share_pct: Math.round(share * 10000) / 100, items_won: s.picks.filter((p) => p.vendor_id === v).length }))));
}

let sql: ReturnType<typeof initSqlJs> | null = null;
export async function runSql(ev: RfxEvent, query: string, whatIf: WhatIf | null): Promise<Table> {
  const g = guardReadOnlySql(query);
  if (!g.ok) throw new Error(g.reason);
  sql ??= initSqlJs({ locateFile: () => path.join(process.cwd(), "node_modules", "sql.js", "dist", "sql-wasm.wasm") });
  const db = new (await sql).Database();
  try {
    const c = compare(ev);
    db.run(SQL_SCHEMA);
    put(db, "items", ev.rfx.items.map((i) => ({ item_id: i.id, name: i.name, spec: i.spec, qty: i.qty, unit: i.unit, site: i.group, last_price: i.last_price, last_spend: i.last_price != null && i.qty != null ? i.last_price * i.qty : null })));
    put(db, "vendors", ev.vendors.map((v) => { const s = c.vendors.find((x) => x.vendor_id === v.id), p = ev.replies[v.id]?.read?.prices; return { vendor_id: v.id, name: v.name, channel: v.channel, replied: +!!s, items_quoted: s?.quoted ?? 0, score: s?.score, failed_reason: s?.failed, total_all_items: s?.total, items_filled_in: s?.filled, payment_days: p?.payment_days, quote_valid_until: p?.valid_until, rebate_pct: p?.rebate?.pct, rebate_min_spend: p?.rebate?.min_spend }; }));
    core(db, "", c);
    if (whatIf) core(db, "_if", compare(ev, whatIf));
    const read = ev.vendors.flatMap((v) => { const r = ev.replies[v.id]?.read; return r ? [{ v, r }] : []; });
    put(db, "charges", read.flatMap(({ v, r }) => r.prices.charges.map((x, i) => ({ vendor_id: v.id, label: x.label, kind: x.kind, amount: ev.decisions[`charge:${v.id}:${i}`]?.value ?? x.amount, currency: x.currency, words: x.excerpt }))));
    put(db, "questions", ev.rfx.questions.map((q) => ({ question_id: q.id, text: q.text, must_pass: +q.must_pass, points: q.points })));
    put(db, "answers", c.quality.map((q) => ({ question_id: q.question_id, vendor_id: q.vendor_id, answer: q.answer, status: q.status, reason: q.reason, file: q.file })));
    put(db, "documents", read.flatMap(({ v, r }) => r.quality.documents.map((d) => ({ vendor_id: v.id, ...d }))));
    put(db, "checks", c.checks.map((k) => ({ title: k.title, detail: k.detail, vendor_id: k.vendor_id, items_affected: k.affects })));
    const out = db.exec(g.sql)[0];
    return out ? { columns: out.columns, rows: out.values.slice(0, 500) as Table["rows"] } : { columns: [], rows: [] };
  } finally { db.close(); }
}

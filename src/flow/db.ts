// Server only. One real SQLite file. AI may only add rows to a throw-away copy; code decides what goes into the real one.
import fs from "node:fs";
import path from "node:path";
import { AsyncLocalStorage } from "node:async_hooks";
import initSqlJs, { type Database } from "sql.js";
import { guardReadOnlySql } from "@/lib/sql-guard";
import { ONLINE } from "./online";
import type { Cell, Row } from "./types";

/** Online, every visitor works on a private throw-away copy of the finished run. */
export const visitor = new AsyncLocalStorage<string>();
export const ROOT = () => visitor.getStore() ?? (ONLINE ? path.join(process.cwd(), "demo") : path.join(process.env.RFX_ROOT ?? process.cwd(), ".data", "flow"));
const FILE = () => path.join(ROOT(), "rfx.sqlite");

export const RFX_TABLES = `CREATE TABLE rfx_items (item_code TEXT, name TEXT, spec TEXT, qty REAL, unit TEXT, last_price REAL, source TEXT);
CREATE TABLE rfx_rules (rule_no INTEGER, strength TEXT, rule TEXT, about TEXT, kind TEXT, ask TEXT);
CREATE TABLE rfx_terms (name TEXT, value TEXT, source TEXT);
CREATE TABLE fx_rates (currency TEXT, inr REAL, source TEXT);`;
export const QUOTE_TABLES = `CREATE TABLE quotes (vendor TEXT, item_code TEXT, status TEXT, their_words TEXT, price REAL, currency TEXT, per_qty REAL, per_unit TEXT, in_one REAL, tax_pct REAL, discount_pct REAL, min_qty REAL, max_qty REAL, source TEXT, doubt TEXT, could_be TEXT, box TEXT, lot TEXT);
CREATE TABLE charges (vendor TEXT, label TEXT, kind TEXT, amount REAL, currency TEXT, per_qty REAL, in_one REAL, item_code TEXT, free_above REAL, source TEXT);
CREATE TABLE discounts (vendor TEXT, label TEXT, percent REAL, amount REAL, min_order_value REAL, min_items REAL, item_code TEXT, other_condition TEXT, source TEXT);
CREATE TABLE terms (vendor TEXT, payment_days REAL, min_order_value REAL, source TEXT);
CREATE TABLE notes (vendor TEXT, note TEXT, source TEXT);`;
export const ANSWER_TABLES = `CREATE TABLE answers (vendor TEXT, rule_no INTEGER, item_code TEXT, number REAL, yes TEXT, said TEXT, source TEXT);`;
const REAL = `${RFX_TABLES}\nCREATE TABLE vendors (vendor TEXT, name TEXT, file TEXT);\n${QUOTE_TABLES.replace("lot TEXT", "lot TEXT, price_inr REAL")}\n${ANSWER_TABLES}`;
export const COLUMNS = Object.fromEntries([...REAL.matchAll(/CREATE TABLE (\w+) \(([^)]*)\)/g)].map((m) => [m[1], m[2].split(", ").map((c) => c.split(" ")[0])]));

let lib: ReturnType<typeof initSqlJs> | null = null;
const sql = () => (lib ??= initSqlJs({ locateFile: (f) => path.join(process.cwd(), "node_modules", "sql.js", "dist", f) }));
export const q = (c: Cell | undefined) => (c == null ? "NULL" : typeof c === "number" ? String(c) : `'${c.replace(/'/g, "''")}'`);
export const insert = (t: string, r: Row) => `INSERT INTO ${t} (${Object.keys(r).join(", ")}) VALUES (${Object.values(r).map(q).join(", ")});`;
function all(db: Database, query: string): Row[] {
  const s = db.prepare(query), out: Row[] = [];
  try { while (s.step()) out.push(s.getAsObject() as Row); } finally { s.free(); }
  return out;
}
/** Opens the real file, does the work and saves. Nothing else can run in between. */
async function real<T>(fn: (db: Database) => T, save: boolean): Promise<T> {
  const S = await sql(), old = fs.existsSync(FILE()), db = old ? new S.Database(fs.readFileSync(FILE())) : new S.Database();
  try {
    if (!old) db.run(REAL);
    else if (!all(db, "PRAGMA table_info(quotes)").some((c) => c.name === "lot")) db.run("ALTER TABLE quotes ADD COLUMN lot TEXT"); // a file from before package prices
    const r = fn(db);
    if (save) { fs.mkdirSync(ROOT(), { recursive: true }); const t = `${FILE()}.${process.hrtime.bigint()}.tmp`; fs.writeFileSync(t, Buffer.from(db.export())); fs.renameSync(t, FILE()); }
    return r;
  } finally { db.close(); }
}
export const readAll = () => real((db) => Object.fromEntries(Object.keys(COLUMNS).map((t) => [t, all(db, `SELECT * FROM ${t}`)])) as Record<string, Row[]>, false);
export const write = (statements: string[]) => real((db) => { db.run("BEGIN"); for (const s of statements) db.run(s); db.run("COMMIT"); }, true);
/** Read-only questions. `extra` adds small tables that exist only for this one question. */
export const select = (query: string, extra: { ddl: string; rows: [string, Row][] } = { ddl: "", rows: [] }) => real((db) => {
  const g = guardReadOnlySql(query); if (!g.ok) throw new Error(g.reason);
  if (/\brecursive\b/i.test(query)) throw new Error("Recursive queries are not allowed");
  if (extra.ddl) db.run(extra.ddl); for (const [t, r] of extra.rows) db.run(insert(t, r));
  const [r] = db.exec(g.sql); return { columns: r?.columns ?? [], rows: (r?.values ?? []) as Cell[][] };
}, false);

/** Splits SQL at each ; that is not inside quotes. */
function statements(text: string) {
  const out: string[] = []; let s = "", inside = false;
  for (const ch of text) { if (ch === "'") inside = !inside; if (ch === ";" && !inside) { out.push(s); s = ""; } else s += ch; }
  return [...out, s].map((x) => x.replace(/^(\s*--[^\n]*\n)+/, "").trim()).filter(Boolean);
}
/** Runs the AI's SQL in a throw-away database. Only plain INSERTs into the tables we name are allowed. */
export async function tryInserts(text: string, ddl: string): Promise<Record<string, Row[]>> {
  const names = [...ddl.matchAll(/CREATE TABLE (\w+)/g)].map((m) => m[1]), S = await sql(), db = new S.Database();
  try {
    db.run(ddl);
    for (const s of statements(text)) {
      const t = s.match(/^INSERT\s+INTO\s+"?(\w+)"?\s*(\(|VALUES)/i)?.[1];
      if (!t || !names.includes(t)) throw new Error(`Only INSERT INTO ${names.join(", ")} is allowed. This is not: ${s.slice(0, 80)}`);
      if (/\bSELECT\b/i.test(s.replace(/'(?:[^']|'')*'/g, ""))) throw new Error("INSERT with SELECT is not allowed");
      db.run(s);
    }
    return Object.fromEntries(names.map((t) => [t, all(db, `SELECT * FROM ${t}`)]));
  } finally { db.close(); }
}
/** Runs one check on made-up answers, to compare what different AIs wrote. */
export async function tryCheck(query: string, rows: Row[]) {
  const g = guardReadOnlySql(query); if (!g.ok) throw new Error(g.reason);
  if (/\brecursive\b/i.test(query)) throw new Error("Recursive queries are not allowed");
  const S = await sql(), db = new S.Database();
  try { db.run(ANSWER_TABLES); for (const r of rows) db.run(insert("answers", r)); return all(db, g.sql); } finally { db.close(); }
}
export const wipe = () => fs.rmSync(FILE(), { force: true });

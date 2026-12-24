// Server only. The tables, and the only place SQL is run. No AI here.
import path from "node:path";
import initSqlJs from "sql.js";
import { guardReadOnlySql } from "@/lib/sql-guard";
import { calculate, sameSpec } from "@/pipeline/calculate";
import type { Item, Run, State } from "@/pipeline/types";
import type { Cell, Expect, Row, Test } from "./types";

export type Data = Record<string, Record<string, Cell>[]>;
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
/** Every detail in the buyer's list that is a plain number becomes a column. */
export function numberDetails(items: Item[]) {
  const names = [...new Set(items.flatMap((i) => i.facts.map((f) => f.name)))];
  return names.filter((n) => items.every((i) => { const v = i.facts.find((f) => f.name === n)?.value; return v == null || /^\d+(\.\d+)?$/.test(v); })).map((name) => ({ name, column: slug(name) }));
}
export function tables(items: Item[]): Record<string, { columns: string[]; about: string }> {
  const d = numberDetails(items);
  return {
    rfx_items: { columns: ["item_code TEXT", "item TEXT", "qty REAL", ...d.map((x) => `asked_${x.column} REAL`)], about: "What the buyer asked for. One row per item." },
    quotes: { columns: ["item_code TEXT", "status TEXT", "price REAL", ...d.map((x) => `offered_${x.column} REAL`)], about: "What ONE vendor offered. At most one row per item, and no row if they never mentioned it. status is 'priced', or 'refused' if they said they cannot supply it (price is then NULL). A 'priced' row can have a NULL price while an exchange rate is still missing; it still counts as priced. offered_ columns are NULL if the vendor did not write that detail." },
    charges: { columns: ["label TEXT", "amount REAL"], about: "Charges this vendor adds on top of the prices. No rows if there are none. amount is NULL if they gave no figure." },
    terms: { columns: ["payment_days REAL"], about: "Exactly one row for this vendor. payment_days is how many days the buyer gets to pay. NULL if they did not say." },
  };
}
export const ddl = (items: Item[], only?: string[]) => Object.entries(tables(items)).filter(([t]) => !only || only.includes(t)).map(([t, x]) => `-- ${x.about}\nCREATE TABLE ${t} (${x.columns.join(", ")});`).join("\n");

let lib: ReturnType<typeof initSqlJs> | null = null;
/** Runs one check on one small, fresh, throw-away database. */
export async function runCheck(sql: string, data: Data, items: Item[]): Promise<Row[]> {
  const guard = guardReadOnlySql(sql); if (!guard.ok) throw new Error(guard.reason);
  if (/\brecursive\b/i.test(sql)) throw new Error("Recursive queries are not allowed");
  lib ??= initSqlJs({ locateFile: (f) => path.join(process.cwd(), "node_modules", "sql.js", "dist", f) });
  const db = new (await lib).Database();
  try {
    db.run(ddl(items));
    for (const [t, rows] of Object.entries(data)) for (const r of rows) { const c = Object.keys(r); db.run(`INSERT INTO ${t} (${c.join(",")}) VALUES (${c.map(() => "?").join(",")})`, c.map((k) => r[k])); }
    const [r] = db.exec(sql); if (!r) return [];
    const at = (n: string) => { const i = r.columns.findIndex((c) => c.toLowerCase() === n); if (i < 0) throw new Error(`The SQL does not return a column called ${n}`); return i; };
    const [s, x, a, o] = ["subject", "result", "asked", "offered"].map(at);
    const tidy = (c: Cell) => (typeof c === "string" ? c.replace(/(\d)\.0\b/g, "$1") : c); // SQLite writes 45 as 45.0
    return r.values.map((v) => ({ subject: String(v[s]), result: String(v[x]), asked: tidy(v[a] as Cell), offered: tidy(v[o] as Cell) }));
  } finally { db.close(); }
}
/** Numbers the SQL uses that the buyer never wrote. An AI must not make up a limit. 0 and 1 are only used for logic, and tiny numbers like 1e-9 only for rounding. */
export function inventedNumbers(sql: string, buyerWords: string): string[] {
  const code = sql.replace(/'(?:[^']|'')*'/g, " ").replace(/--[^\n]*/g, " ");
  const known = new Set(["0", "1", ...(buyerWords.match(/\d+(\.\d+)?/g) ?? [])].map(Number));
  return [...new Set(code.match(/(?<![\w.])\d+(\.\d+)?(e[+-]?\d+)?(?![\w.])/gi) ?? [])].filter((n) => !known.has(Number(n)) && Number(n) > 1e-6);
}
const flat = (e: Expect[]) => e.map((x) => `${x.subject}=${x.result}`).sort().join("; ");
export const sameAnswer = (a: Expect[], b: Expect[]) => flat(a) === flat(b);
/** The referee. A test passes only if the SQL gives exactly the expected answer, nothing more and nothing less. */
export async function runTest(sql: string, test: Test, items: Item[]) {
  const data: Data = {};
  for (const r of test.rows) (data[r.table] ??= []).push(Object.fromEntries(r.cells.map((c) => [c.column, c.value])));
  test.error = undefined;
  try {
    test.got = (await runCheck(sql, data, items)).map((r) => ({ subject: r.subject, result: r.result as Expect["result"] }));
    test.ok = sameAnswer(test.got, test.expect);
  } catch (e) { test.got = undefined; test.ok = false; test.error = e instanceof Error ? e.message : String(e); }
}
/** A test that uses a table or column we do not have is a broken test, not a broken check. */
export function badTest(t: Test, items: Item[]): string | null {
  const all = tables(items), keys = new Map<string, Set<string>>();
  for (const r of t.rows) {
    const cols = all[r.table]?.columns.map((c) => c.split(" ")[0]); if (!cols) return `there is no table ${r.table}`;
    for (const c of r.cells) if (!cols.includes(c.column)) return `${r.table} has no column ${c.column}`;
    const code = r.cells.find((c) => c.column === "item_code")?.value;
    if (code != null) { const k = keys.get(r.table) ?? new Set(); if (k.has(String(code))) return `${r.table} never has two rows for one item`; k.add(String(code)); keys.set(r.table, k); }
  }
  if (all.terms && t.rows.filter((r) => r.table === "terms").length > 1) return "terms always has one row";
  return null;
}

/** One vendor's quote as rows, taken from what the engine already read and proved. */
export function vendorData(st: State, run: Run): Data {
  const d = numberDetails(st.items), calc = calculate(st)[run.id], lineOf = (id: string) => run.lines.find((l) => l.id === id)!;
  return {
    rfx_items: st.items.map((i) => ({ item_code: i.code, item: i.name, qty: i.qty, ...Object.fromEntries(d.map((x) => { const v = i.facts.find((f) => f.name === x.name)?.value; return [`asked_${x.column}`, v == null ? null : Number(v)]; })) })),
    quotes: [
      ...calc.rows.map((r) => ({ item_code: r.code, status: "priced", price: r.price, ...Object.fromEntries(d.map((x) => { const v = lineOf(r.line_id).specs.find((s) => sameSpec(s.name, x.name))?.value.match(/\d+(\.\d+)?/)?.[0]; return [`offered_${x.column}`, v == null ? null : Number(v)]; })) })),
      ...calc.declined.map((c) => ({ item_code: c, status: "refused", price: null, ...Object.fromEntries(d.map((x) => [`offered_${x.column}`, null])) })),
    ],
    charges: run.charges.map((c) => ({ label: c.label, amount: c.amount })),
    terms: [{ payment_days: run.payment?.days ?? null }],
  };
}

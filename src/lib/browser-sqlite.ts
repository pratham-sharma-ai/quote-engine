"use client";
// Browser loader for sql.js: WASM served statically from /sql-wasm.wasm.
import initSqlJs, { type Database, type SqlJsStatic } from "sql.js";
import { buildDatabase, runReadOnly, type QueryResult, type WorkspaceSnapshot } from "./db-hydrate";

let sqlPromise: Promise<SqlJsStatic> | null = null;

export function loadSqlJs(): Promise<SqlJsStatic> {
  if (!sqlPromise) sqlPromise = initSqlJs({ locateFile: () => "/sql-wasm.wasm" });
  return sqlPromise;
}

export async function hydrateBrowserDb(state: WorkspaceSnapshot): Promise<{ db: Database; ms: number }> {
  const SQL = await loadSqlJs();
  const t0 = performance.now();
  const db = buildDatabase(SQL, state);
  return { db, ms: Math.round(performance.now() - t0) };
}

export { runReadOnly, type QueryResult };

// Read-only guard for AI-generated SQL. Runs before anything touches sql.js.

const FORBIDDEN = /\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|ATTACH|DETACH|PRAGMA|REPLACE|VACUUM|REINDEX|TRUNCATE|BEGIN|COMMIT|ROLLBACK|SAVEPOINT|RELEASE)\b/i;

/** Strip string literals and comments so keywords inside them don't trip the guard. */
function stripLiteralsAndComments(sql: string): string {
  return sql
    .replace(/'(?:[^']|'')*'/g, "''")
    .replace(/"(?:[^"]|"")*"/g, '""')
    .replace(/--[^\n]*/g, " ")
    .replace(/\/\*[\s\S]*?\*\//g, " ");
}

export type GuardResult = { ok: true; sql: string } | { ok: false; reason: string };

export function guardReadOnlySql(input: string): GuardResult {
  let sql = input.trim();
  while (sql.endsWith(";")) sql = sql.slice(0, -1).trimEnd();
  if (!sql) return { ok: false, reason: "Empty query" };
  const bare = stripLiteralsAndComments(sql);
  if (bare.includes(";")) return { ok: false, reason: "Multiple statements are not allowed" };
  if (!/^\s*(SELECT|WITH)\b/i.test(bare)) return { ok: false, reason: "Only SELECT / WITH queries are allowed" };
  const bad = bare.match(FORBIDDEN);
  if (bad) return { ok: false, reason: `Keyword not allowed in read-only mode: ${bad[1].toUpperCase()}` };
  return { ok: true, sql };
}

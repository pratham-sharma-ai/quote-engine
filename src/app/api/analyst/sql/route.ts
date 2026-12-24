import { runAnalystSql, type PriorTurn } from "@/lib/ai/tasks";
import { bad, fromAi, snapshotGuard } from "@/lib/api-utils";
import { guardReadOnlySql } from "@/lib/sql-guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const blocked = snapshotGuard();
  if (blocked) return blocked;
  const body = (await req.json().catch(() => null)) as { question?: string; lastError?: { sql: string; error: string }; history?: PriorTurn[] } | null;
  if (!body?.question?.trim()) return bad("question is required");
  const r = await runAnalystSql(body.question, body.lastError, (body.history ?? []).slice(-3));
  // Guard on the server too; the browser guards again before executing.
  const guard = r.data ? guardReadOnlySql(r.data.sql) : null;
  if (guard && !guard.ok) return fromAi({ ...r, ok: false, error: `Generated SQL blocked: ${guard.reason}` });
  return fromAi(r);
}

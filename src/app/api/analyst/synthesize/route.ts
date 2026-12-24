import { runAnalystSynthesis } from "@/lib/ai/tasks";
import { bad, fromAi, snapshotGuard } from "@/lib/api-utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const blocked = snapshotGuard();
  if (blocked) return blocked;
  const body = (await req.json().catch(() => null)) as Parameters<typeof runAnalystSynthesis>[0] | null;
  if (!body?.question || !body.sql || !Array.isArray(body.columns) || !Array.isArray(body.rows)) return bad("question, sql, columns, rows are required");
  return fromAi(await runAnalystSynthesis({ ...body, overrideCount: body.overrideCount ?? 0 }));
}

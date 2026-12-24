import { runClarifyDraft } from "@/lib/ai/tasks";
import { bad, fromAi, snapshotGuard } from "@/lib/api-utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const blocked = snapshotGuard();
  if (blocked) return blocked;
  const body = (await req.json().catch(() => null)) as Parameters<typeof runClarifyDraft>[0] | null;
  if (!body?.vendorId || !Array.isArray(body.flaggedLines) || !body.flaggedLines.length) return bad("vendorId and flaggedLines are required");
  return fromAi(await runClarifyDraft({ vendorId: body.vendorId, flaggedLines: body.flaggedLines.slice(0, 40) }));
}

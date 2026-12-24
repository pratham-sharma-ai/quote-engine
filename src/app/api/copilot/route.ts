import { runCopilotClarify, runCopilotGenerate, runCopilotRevise } from "@/lib/ai/tasks";
import { bad, fromAi, snapshotGuard } from "@/lib/api-utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const blocked = snapshotGuard();
  if (blocked) return blocked;
  const body = (await req.json().catch(() => null)) as {
    mode?: "clarify" | "generate" | "revise";
    revise?: Parameters<typeof runCopilotRevise>[0];
    brief?: string;
    answers?: { question: string; answer: string }[];
  } | null;
  if (body?.mode === "revise") return body.revise?.message?.trim() ? fromAi(await runCopilotRevise(body.revise)) : bad("message is required");
  if (!body?.brief?.trim()) return bad("brief is required");
  if (body.mode === "generate") return fromAi(await runCopilotGenerate(body.brief, body.answers ?? []));
  return fromAi(await runCopilotClarify(body.brief));
}

import { NextResponse } from "next/server";
import { readWorkspace, writeWorkspace } from "@/lib/workspace-file";
import type { Persisted } from "@/lib/workspace";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const disabled = () => process.env.NEXT_PUBLIC_DEMO_MODE === "snapshot";

// GET ?since=<version> → { changed, version, state? }
export async function GET(req: Request) {
  if (disabled()) return NextResponse.json({ enabled: false });
  const since = Number(new URL(req.url).searchParams.get("since") ?? -1);
  const w = readWorkspace();
  if (!w) return NextResponse.json({ enabled: true, version: 0, changed: false });
  if (w.version <= since) return NextResponse.json({ enabled: true, version: w.version, changed: false });
  return NextResponse.json({ enabled: true, version: w.version, changed: true, updated_by: w.updated_by, state: w.state });
}

export async function PUT(req: Request) {
  if (disabled()) return NextResponse.json({ enabled: false }, { status: 404 });
  const body = (await req.json().catch(() => null)) as { state?: Persisted } | null;
  if (!body?.state || typeof body.state !== "object") return NextResponse.json({ ok: false, error: "state required" }, { status: 400 });
  const w = writeWorkspace(body.state, "web-ui");
  return NextResponse.json({ ok: true, version: w.version });
}

import { NextResponse } from "next/server";
import { liveAiEnabled } from "./claude-cli";

export const SNAPSHOT_MESSAGE = "Snapshot mode — live AI runs on the presenter's laptop";

export function snapshotGuard(): NextResponse | null {
  return liveAiEnabled() ? null : NextResponse.json({ ok: false, error: SNAPSHOT_MESSAGE }, { status: 503 });
}

export function bad(error: string, status = 400) {
  return NextResponse.json({ ok: false, error }, { status });
}

export function fromAi<T extends { ok: boolean; error?: string }>(r: T, extra: Record<string, unknown> = {}) {
  return NextResponse.json({ ...r, ...extra, extraction_mode: "live_claude" }, { status: r.ok ? 200 : 502 });
}

import { NextResponse } from "next/server";
import { vendorSent } from "@/engine/actions";
import { byToken } from "@/engine/store";
import { bad, snapshotGuard } from "@/lib/api-utils";
/** A vendor replies through their own link: words, files, or both. */
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const blocked = snapshotGuard(); if (blocked) return blocked;
  const hit = byToken((await params).token);
  if (!hit) return bad("This link does not work any more", 404);
  try {
    const form = await req.formData();
    const files = await Promise.all(form.getAll("file").filter((f): f is File => f instanceof File && f.size > 0).map(async (f) => ({ name: f.name, data: Buffer.from(await f.arrayBuffer()) })));
    vendorSent(hit.ev.id, hit.vendor.id, String(form.get("text") ?? ""), files);
    return NextResponse.json({ ok: true });
  } catch (e) { return bad(e instanceof Error ? e.message : String(e)); }
}

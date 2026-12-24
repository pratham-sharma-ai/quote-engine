import { NextResponse } from "next/server";
import { say } from "@/engine/actions";
import { change, createEvent, listEvents, putFile } from "@/engine/store";
import { bad, snapshotGuard } from "@/lib/api-utils";
export const dynamic = "force-dynamic";

export async function GET() { return NextResponse.json(listEvents()); }
/** Start a new RFx from the buyer's first message and any files. */
export async function POST(req: Request) {
  const blocked = snapshotGuard(); if (blocked) return blocked;
  try {
    const form = await req.formData(), text = String(form.get("text") ?? "").trim();
    const files = form.getAll("file").filter((f): f is File => f instanceof File && f.size > 0);
    if (!text && !files.length) return bad("Tell us what you need to buy");
    const ev = createEvent();
    for (const f of files) { const saved = putFile(ev.id, f.name, Buffer.from(await f.arrayBuffer())); change(ev.id, (e) => { e.library.push(saved); }); }
    say(ev.id, text || "Here are my files.", files.map((f) => f.name));
    return NextResponse.json({ id: ev.id });
  } catch (e) { return bad(e instanceof Error ? e.message : String(e)); }
}

import fs from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import SAMPLES from "@/data/sample-replies.json";
import * as act from "@/engine/actions";
import { compare } from "@/engine/compute";
import { change, load, putFile } from "@/engine/store";
import { bad, snapshotGuard } from "@/lib/api-utils";
export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

const samplesFor = (name: string) => (SAMPLES as Record<string, string[]>)[name];
export async function GET(req: Request, { params }: Ctx) {
  const ev = load((await params).id);
  if (!ev) return bad("This RFx does not exist", 404);
  if (new URL(req.url).searchParams.get("v") === String(ev.version)) return NextResponse.json({ same: true });
  return NextResponse.json({ event: ev, comparison: compare(ev), has_samples: ev.vendors.some((v) => samplesFor(v.name) && !ev.replies[v.id]?.files.length) });
}

export async function POST(req: Request, { params }: Ctx) {
  const blocked = snapshotGuard(); if (blocked) return blocked;
  const { id } = await params;
  const ev = load(id);
  if (!ev) return bad("This RFx does not exist", 404);
  try {
    if ((req.headers.get("content-type") ?? "").includes("multipart")) {
      const form = await req.formData(), text = String(form.get("text") ?? ""), vendor = form.get("vendor");
      const files = await Promise.all(form.getAll("file").filter((f): f is File => f instanceof File && f.size > 0).map(async (f) => ({ name: f.name, data: Buffer.from(await f.arrayBuffer()) })));
      if (vendor) act.vendorSent(id, String(vendor), text, files);
      else {
        const saved = files.map((f) => putFile(id, f.name, f.data));
        change(id, (e) => { e.library.push(...saved); });
        act.say(id, text.trim() || "Here are my files.", files.map((f) => f.name));
      }
      return NextResponse.json({ ok: true });
    }
    const b = await req.json();
    if (b.vendor && !ev.vendors.some((v) => v.id === b.vendor)) return bad("Unknown vendor");
    switch (b.action) {
      case "say": if (!String(b.text ?? "").trim()) return bad("Say something first"); act.say(id, String(b.text)); break;
      case "sent": change(id, (e) => { e.replies[b.vendor].sent_at = new Date().toISOString(); }); break;
      case "read": act.readVendor(id, b.vendor); break;
      case "follow_up": await act.draftFollowUp(id, b.vendor); break;
      case "ask": if (!String(b.question ?? "").trim()) return bad("Ask something first"); act.askAbout(id, String(b.question)); break;
      case "decide": act.decide(id, String(b.key), b.how, b.value); break;
      case "rule": act.setRule(id, String(b.rule), b.value ?? null); break;
      case "award": act.award(id); break;
      case "sample_replies":
        for (const v of ev.vendors) if (samplesFor(v.name) && !ev.replies[v.id]?.files.length) act.vendorSent(id, v.id, "", await Promise.all(samplesFor(v.name).map(async (f) => ({ name: f, data: await fs.readFile(path.join(process.cwd(), "public", "sample-quotes", f)) }))));
        break;
      default: return bad("Unknown action");
    }
    return NextResponse.json({ ok: true });
  } catch (e) { return bad(e instanceof Error ? e.message : String(e)); }
}

import { NextResponse } from "next/server";
import { bad, snapshotGuard } from "@/lib/api-utils";
import { calculate } from "@/pipeline/calculate";
import { LIST, change, changeRun, load, newRun, put, reset } from "@/pipeline/state";
import { isLive, readList, rematch, runFile } from "@/pipeline/steps";
import type { State, View } from "@/pipeline/types";
import { norm } from "@/pipeline/words";
export const dynamic = "force-dynamic";

function view(s: State): View {
  // If the app was restarted in the middle of a run, say so instead of waiting for ever.
  for (const r of s.runs) if (!isLive(r.id) && !r.error && Object.values(r.steps).some((x) => x.state === "run")) r.error = "This run was stopped. Please run it again.";
  const { learned, ...rest } = s;
  return { ...rest, learned: learned.length, calc: calculate(s) };
}
const start = (fn: Promise<unknown>) => { void fn.catch(console.error); };

export async function GET() {
  const s = load();
  if (!s.items.length && !s.list_error && !isLive("list") && !snapshotGuard()) start(readList(s.list_name === LIST ? LIST : s.list_name, s.list_name));
  return NextResponse.json(view(load()));
}
export async function POST(req: Request) {
  const blocked = snapshotGuard(); if (blocked) return blocked;
  try {
    if (req.headers.get("content-type")?.includes("multipart")) {
      const f = await req.formData(), file = f.get("file"), text = String(f.get("text") ?? "").trim();
      const given = file instanceof File && file.size > 0 ? { name: file.name, data: Buffer.from(await file.arrayBuffer()) as Buffer | string } : text ? { name: "Pasted message.txt", data: text } : null;
      if (!given) return bad("Add a file or paste a message");
      const saved = put(given.name, given.data);
      if (f.get("kind") === "list") {
        start(readList(saved, given.name).then(() => { const s = load(); if (!s.list_error) for (const r of s.runs) if (r.lines.length) start(rematch(r.id)); }));
        return NextResponse.json({ ok: true });
      }
      const run = newRun(saved, given.name.replace(/\.\w+$/, ""));
      change((s) => { s.runs.push(run); }); start(runFile(run.id));
      return NextResponse.json({ ok: true, id: run.id });
    }
    const b = await req.json(), num = Number(b.value), good = Number.isFinite(num) && num >= 0;
    switch (b.do) {
      case "run": start(runFile(b.run)); break;
      case "run_all": for (const r of load().runs) if (r.steps.read.state === "wait" || r.error) start(runFile(r.id)); break;
      case "rate": if (!(good && num > 0)) return bad("Type a number"); change((s) => { s.fx[b.id] = num; }); break;
      case "charge": if (!good) return bad("Type a number"); changeRun(b.run, (r) => { const c = r.charges.find((x) => x.id === b.id); if (c) c.typed = num; }); break;
      case "ok": changeRun(b.run, (r) => { r.fixes[b.code] = { ok: true }; }); break;
      case "price": if (!(good && num > 0)) return bad("Type a number"); changeRun(b.run, (r) => { r.fixes[b.code] = { price: num }; }); break;
      case "reading": if (!(good && num > 0)) return bad("Type a number"); changeRun(b.run, (r) => { const l = r.lines.find((x) => x.id === b.line); if (l) { l.price = num; l.price_words = String(b.value); l.proof = { ok: true, text: `You read it as ${b.value}`, at: null }; } }); break;
      case "undo": changeRun(b.run, (r) => { delete r.fixes[b.code]; }); break;
      case "match": changeRun(b.run, (r, s) => {
        const l = r.lines.find((x) => x.id === b.line); if (!l || !s.items.some((i) => i.code === b.code)) return;
        for (const c of l.match?.codes ?? []) delete r.fixes[c];
        l.match = { by: "you", codes: [b.code], why: "You matched this", sure: true, maybe: [] };
        const vendor = norm(r.vendor || r.label), words = norm(l.label);
        s.learned = [...s.learned.filter((x) => !(x.vendor === vendor && x.words === words)), { vendor, words, codes: [b.code] }];
      }); break;
      case "remove": change((s) => { s.runs = s.runs.filter((r) => r.id !== b.run); }); break;
      case "reset": reset(); break;
      default: return bad("Unknown action");
    }
    return NextResponse.json({ ok: true });
  } catch (e) { return bad(e instanceof Error ? e.message : String(e)); }
}

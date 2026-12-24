import { act, actOnline, startQuote, startRfx, view } from "@/flow/act";
import { ONLINE, type Act } from "@/flow/online";
import { isLive } from "@/flow/read";
import { change, load, put, reset } from "@/flow/store";
import { visit } from "@/flow/visit";
export const runtime = "nodejs"; export const dynamic = "force-dynamic"; export const maxDuration = 60;

export type FlowView = Awaited<ReturnType<typeof view>>;
export async function GET() { return Response.json(await view()); }

const small = (f: File) => { if (f.size > 25e6) throw new Error(`${f.name} is over 25 MB.`); return f.arrayBuffer().then((b) => Buffer.from(b)); };
export async function POST(req: Request) {
  try {
    if (!ONLINE && req.headers.get("content-type")?.includes("multipart/form-data")) {
      const f = await req.formData(), files = f.getAll("files").filter((x): x is File => x instanceof File && x.size > 0); if (!files.length) throw new Error("Choose a file first.");
      if (f.get("kind") === "rfx") { const s = load(); if ([s.rfx, ...s.quotes].some((d) => d && isLive(d.id))) throw new Error("Wait until the reading is finished."); const data = await small(files[0]); reset(); const d = put(files[0].name, data); change((x) => { x.rfx = d; }); startRfx(d); }
      else { if (!load().rfx) throw new Error("Add your RFx first."); for (const x of files) { const d = put(x.name, await small(x)); change((s) => { s.quotes.push(d); s.result = null; }); startQuote(d); } }
      return Response.json(await view());
    }
    const b = await req.json() as Act & { before?: Act[] };
    if (ONLINE) return Response.json(await visit([...(b.before ?? []), b], actOnline, view));
    await act(b);
    return Response.json(await view());
  } catch (e) { return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 400 }); }
}

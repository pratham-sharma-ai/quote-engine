"use client";
import { cx } from "@/engine/ui";
import type { Line, Run } from "@/pipeline/types";

/** The proof. Every price can be traced back to its place in the photo. */
export function Photo({ run, line }: { run: Run; line?: Line }) {
  const src = `/api/engine/file/${encodeURIComponent(run.file)}`, boxes = run.lines.filter((l) => l.box?.length === 4), b = line?.box?.length === 4 ? line.box : null;
  return (
    <section aria-label="The photo" className="flex min-h-0 flex-col overflow-y-auto bg-slate-50">
      <div className="relative">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt="The photo the vendor sent" className="block w-full" />
        {boxes.map((l) => { const [x1, y1, x2, y2] = l.box!; return <span key={l.id} className={cx("absolute rounded-sm", l.id === line?.id ? "outline-3 outline-red-600" : l.proof && !l.proof.ok ? "outline-2 outline-amber-500" : "")} style={{ left: `${x1 / 10 - 0.6}%`, top: `${y1 / 10 - 0.3}%`, width: `${(x2 - x1) / 10 + 1.2}%`, height: `${(y2 - y1) / 10 + 0.6}%` }} />; })}
      </div>
      <div className="px-4 py-3 text-sm">
        {b ? <><Zoom src={src} box={b} /><p className="mt-2 text-slate-600"><span className="font-medium text-slate-900">{line!.label}</span>, cut straight from the photo.</p></> : <p className="text-slate-500">{boxes.length ? "Click any line to see its place in the photo." : "The photo, as the vendor sent it."}</p>}
      </div>
    </section>
  );
}
function Zoom({ src, box: [x1, y1, x2, y2] }: { src: string; box: number[] }) {
  const w = Math.min(1000, (x2 - x1) * 2.2), h = (y2 - y1) * 2, x = Math.max(0, Math.min(1000 - w, (x1 + x2) / 2 - w / 2)), y = Math.max(0, Math.min(1000 - h, (y1 + y2) / 2 - h / 2));
  return (
    <div className="relative w-full overflow-hidden rounded border border-slate-300" style={{ aspectRatio: `${w * 1100} / ${h * 1510}` }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="The price, enlarged" className="absolute max-w-none" style={{ width: `${100000 / w}%`, left: `${(-x * 100) / w}%`, top: `${(-y * 100) / h}%` }} />
    </div>
  );
}

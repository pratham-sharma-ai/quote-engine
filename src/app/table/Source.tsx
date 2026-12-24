"use client";
import { useEffect, useRef, useState } from "react";
import { cx } from "@/engine/ui";
import type { Run } from "@/pipeline/types";

/** The vendor's own file. Lines the engine used are tinted; the one you clicked is marked. */
export function Source({ run, at }: { run: Run; at: number | null }) {
  const pdf = /\.pdf$/i.test(run.file), src = `/api/engine/file/${encodeURIComponent(run.file)}`, mark = useRef<HTMLTableRowElement>(null);
  const [text, setText] = useState(false), used = new Set(run.lines.flatMap((l) => l.proof?.at ?? []));
  useEffect(() => { if (at != null) setText(true); }, [at]);
  useEffect(() => { mark.current?.scrollIntoView({ block: "center", behavior: "smooth" }); }, [at, text]);
  const showText = run.text.length > 0 && !run.photo && (!pdf || text);
  return (
    <section aria-label="The vendor's file" className="flex min-h-0 flex-col border-r border-slate-200 bg-slate-50">
      <div className="flex h-11 shrink-0 items-center justify-between gap-4 px-5 text-sm text-slate-500"><span className="truncate">{run.file}</span>{pdf && run.text.length > 0 && !run.photo && <button className="shrink-0 underline underline-offset-4 hover:text-slate-900" onClick={() => setText(!text)}>{text ? "Show the PDF" : "Show its text"}</button>}</div>
      <div className="min-h-0 grow overflow-auto">
        {showText ? <table className="w-full border-separate border-spacing-0 pb-6 text-[13px] leading-snug"><tbody>{run.text.map((l, i) => {
          const cells = l.split(" | ");
          return <tr key={i} ref={i === at ? mark : undefined} className={cx(i === at ? "bg-amber-200" : used.has(i) && "bg-white")}>{cells.length > 2 ? cells.map((c, k) => <td key={k} className="py-1 pr-2 first:pl-5">{c}</td>) : <td colSpan={12} className="whitespace-pre-wrap px-5 py-1">{l}</td>}</tr>;
        })}</tbody></table>
        : pdf ? <iframe title="The vendor's PDF" src={`${src}#toolbar=0&navpanes=0&view=FitH`} className="h-full w-full" />
        // eslint-disable-next-line @next/next/no-img-element
        : /\.(jpe?g|png|webp)$/i.test(run.file) ? <img src={src} alt="The photo the vendor sent" className="w-full" />
        : <p className="px-5 text-[15px] text-slate-500">{run.steps.read.state === "run" ? "Opening the file…" : "The file shows here when you run the engine."}</p>}
      </div>
    </section>
  );
}

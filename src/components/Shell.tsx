"use client";
import { useEffect, useRef, useState } from "react";
import { MoreHorizontal } from "lucide-react";
import { COMPANY_NAME } from "@/data/company-seed";
import { IS_SNAPSHOT_MODE, SNAPSHOT_MESSAGE } from "@/lib/snapshot";
import { useWorkspace } from "@/lib/store";
import { Button, Drawer, cx } from "./ui";
import { AuditLog, RulesPanel } from "./Stage0Rules";

const STAGES = [
  { n: 1, label: "Write the RFx" },
  { n: 2, label: "Vendor replies" },
  { n: 3, label: "Compare and ask" },
];

export function TopBar() {
  const { stage, setStage, loadSnapshot, reset } = useWorkspace();
  const [menu, setMenu] = useState(false);
  const [panel, setPanel] = useState<"rules" | "log" | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setMenu(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [menu]);
  const item = (label: string, fn: () => void) => (
    <button key={label} onClick={() => { setMenu(false); fn(); }} className="block w-full px-4 py-2 text-left text-sm text-slate-700 hover:bg-slate-50">{label}</button>
  );

  return (
    <div className="border-b border-slate-200 bg-white">
      <div className="bg-slate-50 px-6 py-1 text-center text-[11px] text-slate-500">
        Illustrative scenario for {COMPANY_NAME} (anonymised eastern India biscuit maker) — all RFx SKUs, PO baselines, and vendor quotes are synthetic.
        {IS_SNAPSHOT_MODE && <> · {SNAPSHOT_MESSAGE}</>}
      </div>
      <div className="mx-auto grid max-w-[1480px] grid-cols-[1fr_auto_1fr] items-center px-6">
        <div className="text-sm font-medium text-slate-900">Carton buying, Q1</div>
        <nav className="flex gap-8">
          {STAGES.map((s) => (
            <button key={s.n} onClick={() => { setStage(s.n); window.scrollTo({ top: 0 }); }} aria-current={stage === s.n ? "step" : undefined}
              className={cx("border-b-2 py-3 text-sm", stage === s.n ? "border-brand font-semibold text-slate-900" : "border-transparent text-slate-500 hover:text-slate-900")}>
              {s.n}. {s.label}
            </button>
          ))}
        </nav>
        <div ref={ref} className="relative justify-self-end">
          <button onClick={() => setMenu((m) => !m)} aria-label="Menu" aria-expanded={menu} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><MoreHorizontal className="h-5 w-5" /></button>
          {menu && (
            <div className="absolute right-0 top-10 z-40 w-48 rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
              {item("Load demo", loadSnapshot)}
              {item("Our buying rules", () => setPanel("rules"))}
              {item("History of changes", () => setPanel("log"))}
              {item("Start over", () => { if (confirm("Clear everything and start over?")) reset(); })}
            </div>
          )}
        </div>
      </div>
      <Drawer open={!!panel} onClose={() => setPanel(null)} title={panel === "log" ? "History of changes" : "Our buying rules"} width="w-[900px]">{panel === "log" ? <AuditLog /> : <RulesPanel />}</Drawer>
    </div>
  );
}

export function PageHeader({ title, sub }: { title: string; sub?: React.ReactNode }) {
  return (
    <div className="mb-10">
      <h1 className="text-3xl font-semibold tracking-tight text-slate-900">{title}</h1>
      {sub && <p className="mt-2 text-lg text-slate-500">{sub}</p>}
    </div>
  );
}

export function NextButton({ next, label }: { next: number; label: string }) {
  const { setStage } = useWorkspace();
  return <Button variant="primary" onClick={() => { setStage(next); window.scrollTo({ top: 0 }); }}>{label} →</Button>;
}

/** Shown on step 3 before any quote has been read. */
export function NoQuotes() {
  const { setStage, loadSnapshot } = useWorkspace();
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="No quotes read yet" sub="Read the vendor quotes first, or load the finished example." />
      <div className="flex gap-3"><Button variant="primary" onClick={() => setStage(2)}>Go to quotes</Button><Button onClick={loadSnapshot}>Load demo</Button></div>
    </div>
  );
}

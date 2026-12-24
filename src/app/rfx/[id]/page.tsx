"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Comparison } from "@/engine/compute";
import type { RfxEvent } from "@/engine/types";
import { Problem, cx, post } from "@/engine/ui";
import { Write } from "./Write";
import { Vendors } from "./Vendors";
import { Compare } from "./Compare";

export interface View { event: RfxEvent; comparison: Comparison; has_samples: boolean }
export type Act = (body: object | FormData) => Promise<void>;
const STEPS = ["Write the RFx", "Vendor replies", "Compare and ask"];

export default function Rfx() {
  const { id } = useParams<{ id: string }>(), url = `/api/rfx/${id}`;
  const [view, setView] = useState<View | null>(null), [step, setStep] = useState(1), [error, setError] = useState(""), version = useRef(0);
  const refresh = useCallback(async () => {
    const r = await fetch(`${url}?v=${version.current}`), j = await r.json();
    if (!r.ok) return setError(j.error);
    if (!j.same) { version.current = j.event.version; setView(j); }
  }, [url]);
  useEffect(() => {
    // Everything lives on the server, so a reply sent from a vendor's phone shows up here by itself.
    const tick = () => refresh().catch(() => {});
    void tick(); const t = setInterval(tick, 1200); return () => clearInterval(t);
  }, [refresh]);
  const act: Act = async (body) => { setError(""); try { await post(url, body); await refresh(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); throw e; } };
  if (!view) return <main className="p-10">{error ? <Problem>{error}</Problem> : null}</main>;
  const { event } = view, ready = [true, event.vendors.length > 0 && event.rfx.items.length > 0, view.comparison.vendors.length > 0];
  return (
    <div className="flex h-screen flex-col">
      <header className="grid shrink-0 grid-cols-[1fr_auto_1fr] items-center border-b border-slate-200 px-6">
        <Link href="/buy" className="truncate pr-6 text-slate-500 hover:text-slate-900">← New RFx</Link>
        <nav className="flex gap-8">{STEPS.map((s, i) => <button key={s} disabled={!ready[i]} onClick={() => setStep(i + 1)} aria-current={step === i + 1 ? "step" : undefined} className={cx("border-b-2 py-4 text-[15px] disabled:text-slate-300", step === i + 1 ? "border-brand font-semibold" : "border-transparent text-slate-500 enabled:hover:text-slate-900")}>{i + 1}. {s}</button>)}</nav>
        <span />
      </header>
      {error && <div className="px-6 pt-3"><Problem>{error}</Problem></div>}
      <main className="min-h-0 flex-1">
        {step === 1 && <Write view={view} act={act} next={() => setStep(2)} />}
        {step === 2 && <Vendors view={view} act={act} next={() => setStep(3)} />}
        {step === 3 && <Compare view={view} act={act} />}
      </main>
    </div>
  );
}

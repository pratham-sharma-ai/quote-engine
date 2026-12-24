"use client";
import { useCallback, useEffect, useState } from "react";
import type { FlowView } from "@/app/api/flow/route";
import { Problem, cx } from "@/engine/ui";
import { Award } from "./flow/Award";
import type { Post } from "./flow/Bits";
import { Quotes } from "./flow/Quotes";
import { Rfx } from "./flow/Rfx";
import { ONLINE, VIDEO, type Act } from "@/flow/online";

const KEY = "rfx-did", did = (): Act[] => { try { return JSON.parse(sessionStorage.getItem(KEY) ?? "[]"); } catch { return []; } };
const TABS = ["RFx", "Quotes", "Award"] as const;
export default function Home() {
  const [v, setV] = useState<FlowView | null>(null), [tab, setTab] = useState(0), [error, setError] = useState(""), [sure, setSure] = useState(false);
  const get = useCallback(async () => { if (ONLINE && did().length) { try { const r = await fetch("/api/flow", { method: "POST", body: JSON.stringify({ do: "view", before: did() }) }); if (r.ok) return setV(await r.json()); } catch { /* show the saved run */ } sessionStorage.removeItem(KEY); } try { const r = await fetch("/api/flow"); if (r.ok) setV(await r.json()); } catch { /* try again on the next round */ } }, []);
  const busy = !!v && (v.rfx?.state === "reading" || v.quotes.some((d) => d.state === "reading") || !!v.checking || v.result?.tips_state === "run" || v.qa.some((q) => q.state === "run"));
  useEffect(() => { void get(); }, [get]);
  useEffect(() => { if (ONLINE) return; const t = setInterval(() => void get(), busy ? 1200 : 6000); return () => clearInterval(t); }, [busy, get]);
  const post: Post = async (body) => { setError(""); if (ONLINE && !(body instanceof FormData)) body = { ...body, before: did() }; try { const r = await fetch("/api/flow", { method: "POST", ...(body instanceof FormData ? { body } : { body: JSON.stringify(body), headers: { "content-type": "application/json" } }) }), j = await r.json(); if (!r.ok) { setError(j.error); return false; } if (ONLINE) { const { before, ...a } = body as Act & { before: Act[] }; sessionStorage.setItem(KEY, JSON.stringify([...before.filter((x) => a.do !== "run" || x.do !== "run"), a])); } setV(j); return true; } catch { setError("The app did not answer. Is it still running?"); return false; } };
  if (!v) return <main className="p-10 text-slate-500">Loading</main>;
  const off = [false, v.rfx?.state !== "done", !v.quotes.some((d) => d.state === "done")];
  return <main className="mx-auto min-h-screen max-w-6xl px-6 pb-24">
    <nav aria-label="Steps" className="flex items-center gap-8 border-b border-slate-200">{TABS.map((t, i) => <button key={t} disabled={off[i]} aria-current={tab === i ? "step" : undefined} onClick={() => { setTab(i); setError(""); }} className={cx("-mb-px border-b-2 py-5 text-[17px] disabled:text-slate-300", tab === i ? "border-slate-900 font-medium" : "border-transparent text-slate-500 enabled:hover:text-slate-900")}>{i + 1}. {t}</button>)}
      {v.rfx && (!ONLINE || did().length > 0) && <span className="ml-auto text-sm text-slate-500">{sure ? <>{ONLINE ? "Undo your changes?" : "Start a new one? This run is kept in a folder."} <button className="ml-2 underline underline-offset-4" onClick={async () => { if (ONLINE) { sessionStorage.removeItem(KEY); await get(); } else if (await post({ do: "reset" })) setTab(0); setSure(false); }}>Yes</button><button className="ml-3 underline underline-offset-4" onClick={() => setSure(false)}>No</button></> : <button onClick={() => setSure(true)}>Start again</button>}</span>}</nav>
    {ONLINE && <p className="mt-4 rounded-lg bg-slate-50 px-4 py-3 text-[15px] text-slate-600">A finished run on made-up data. Change an answer or a limit, then calculate again: that works here. Adding files and typing questions are off, because the AI runs on my laptop. <a href={VIDEO} target="_blank" rel="noreferrer" className="underline underline-offset-4">See them in the video</a></p>}
    <div className={ONLINE ? "pt-6" : "pt-10"}>{error && <div className="mb-6"><Problem>{error}</Problem></div>}{tab === 0 ? <Rfx v={v} post={post} /> : tab === 1 ? <Quotes v={v} post={post} /> : <Award v={v} post={post} />}</div>
  </main>;
}

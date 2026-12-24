"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowUp, Paperclip, X } from "lucide-react";
import { shrinkImage } from "@/lib/image-resize";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");
export const btn = "inline-flex items-center justify-center rounded-lg bg-slate-900 px-5 py-2.5 text-[15px] font-medium text-white hover:bg-black disabled:opacity-30";
export const btn2 = "inline-flex items-center justify-center rounded-lg border border-slate-300 px-4 py-2 text-[15px] hover:border-slate-900 disabled:opacity-40";
export const link = "underline underline-offset-4 hover:text-slate-900";
export const ACCEPT = ".pdf,.jpg,.jpeg,.png,.webp,.xlsx,.xls,.csv,.docx,.txt,.eml";

/** 2027-02-15 becomes 15 Feb 2027. */
export const day = (d: string | null) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(`${d}T00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : d);
export function money(x: number, cur: string) {
  const s = x < 0 ? "-" : "", a = Math.abs(x);
  if (cur === "INR") return a >= 1e7 ? `${s}₹${(a / 1e7).toFixed(2)} crore` : a >= 1e5 ? `${s}₹${(a / 1e5).toFixed(2)} lakh` : `${s}₹${Math.round(a).toLocaleString("en-IN")}`;
  return `${s}${cur === "USD" ? "$" : cur + " "}${Math.round(a).toLocaleString("en-US")}`;
}

export function Say({ who, children }: { who: "me" | "ai"; children: ReactNode }) {
  return who === "me" ? <div className="ml-10 w-fit max-w-full self-end whitespace-pre-wrap rounded-2xl rounded-br-md bg-slate-900 px-4 py-2.5 text-[15px] leading-relaxed text-white">{children}</div> : <div className="whitespace-pre-wrap text-[15px] leading-relaxed">{children}</div>;
}
export function Waiting({ what, since }: { what: string; since: number }) {
  const [t, setT] = useState(() => Date.now());
  useEffect(() => { const i = setInterval(() => setT(Date.now()), 500); return () => clearInterval(i); }, []);
  return <span className="text-slate-500">{what}… {Math.max(0, Math.round((t - since) / 1000))}s</span>;
}
export const Problem = ({ children }: { children: ReactNode }) => <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-[15px] text-red-800">{children}</p>;

/** Type, attach or drop files, send. Used by the buyer, the chat and the vendor's page. */
export function Composer({ label, placeholder, busy, files: canAttach = true, rows = 2, send, onSend }: { label: string; placeholder: string; busy?: boolean; files?: boolean; rows?: number; send?: string; onSend: (text: string, files: File[]) => Promise<void> | void }) {
  const [text, setText] = useState(""), [files, setFiles] = useState<File[]>([]), [over, setOver] = useState(false), [error, setError] = useState(""), [going, setGoing] = useState(false);
  const pick = useRef<HTMLInputElement>(null);
  const off = busy || going || (!text.trim() && !files.length);
  const add = async (l: FileList | null) => { if (l && canAttach) { const n = await Promise.all([...l].map((f) => shrinkImage(f))); setFiles((x) => [...x, ...n]); } };
  async function go() { if (off) return; setGoing(true); setError(""); try { await onSend(text.trim(), files); setText(""); setFiles([]); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } setGoing(false); }
  return (
    <form className="shrink-0" onSubmit={(e) => { e.preventDefault(); void go(); }} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); void add(e.dataTransfer.files); }}>
      <div className={cx("rounded-xl border bg-white focus-within:border-slate-900", over ? "border-slate-900 bg-slate-50" : "border-slate-300")}>
        <textarea aria-label={label} rows={rows} value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !send) { e.preventDefault(); void go(); } }} className="block w-full resize-none bg-transparent px-4 pt-3 text-[15px] outline-none" />
        {files.length > 0 && <ul className="flex flex-wrap gap-2 px-3 pt-2">{files.map((f, i) => <li key={i} className="flex items-center gap-1.5 rounded-md bg-slate-100 px-2 py-1 text-sm">{f.name}<button type="button" aria-label={`Remove ${f.name}`} onClick={() => setFiles(files.filter((_, k) => k !== i))}><X className="h-3.5 w-3.5" /></button></li>)}</ul>}
        <div className="flex items-center justify-between p-2">
          {canAttach ? <button type="button" onClick={() => pick.current?.click()} className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm text-slate-500 hover:bg-slate-100 hover:text-slate-900"><Paperclip className="h-4 w-4" />Add files</button> : <span />}
          <input ref={pick} type="file" multiple hidden accept={ACCEPT} onChange={(e) => { void add(e.target.files); e.target.value = ""; }} />
          {send ? <button disabled={off} className={btn}>{send}</button> : <button aria-label="Send" disabled={off} className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900 text-white disabled:opacity-25"><ArrowUp className="h-4.5 w-4.5" /></button>}
        </div>
      </div>
      {error && <div className="mt-2"><Problem>{error}</Problem></div>}
    </form>
  );
}
export function Drawer({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === "Escape" && onClose(); window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-slate-900/20" onClick={onClose} />
      <aside role="dialog" aria-label={title} className="relative flex h-full w-[600px] max-w-full flex-col bg-white shadow-xl">
        <header className="flex items-center justify-between border-b border-slate-200 px-6 py-4"><h2 className="font-semibold">{title}</h2><button onClick={onClose} aria-label="Close" className="rounded p-1 text-slate-500 hover:bg-slate-100"><X className="h-4 w-4" /></button></header>
        <div className="flex-1 overflow-y-auto p-6 text-[15px] leading-relaxed">{children}</div>
      </aside>
    </div>
  );
}
export async function post(url: string, body: object | FormData) {
  const r = await fetch(url, body instanceof FormData ? { method: "POST", body } : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({ ok: false, error: "Something went wrong. Please try again." }));
  if (!r.ok || j.ok === false) throw new Error(j.error ?? "Something went wrong");
  return j;
}
export const form = (text: string, files: File[], extra: Record<string, string> = {}) => { const f = new FormData(); f.set("text", text); for (const [k, v] of Object.entries(extra)) f.set(k, v); for (const x of files) f.append("file", x); return f; };

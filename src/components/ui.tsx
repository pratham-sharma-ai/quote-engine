"use client";
import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { AlertTriangle, CheckCircle2, CircleDashed, CircleSlash, Info, Loader2, X, XCircle } from "lucide-react";
import { resolveCitation, STATUS_LABEL, STATUS_TONE, type Tone } from "@/lib/kg";
import { IS_SNAPSHOT_MODE, SNAPSHOT_MESSAGE } from "@/lib/snapshot";
import type { LineStatus } from "@/lib/types";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

type Variant = "primary" | "secondary" | "ghost" | "danger";
export function Button({ variant = "secondary", size = "md", loading, live, className, children, disabled, title, ...rest }:
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: "sm" | "md"; loading?: boolean; live?: boolean }) {
  const blocked = live && IS_SNAPSHOT_MODE;
  return (
    <button
      {...rest}
      disabled={disabled || loading || blocked}
      title={blocked ? SNAPSHOT_MESSAGE : title}
      className={cx(
        "inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap",
        size === "sm" ? "h-8 px-3 text-sm" : "h-11 px-5 text-base",
        variant === "primary" && "bg-indigo-600 text-white hover:bg-black",
        variant === "secondary" && "border border-slate-300 bg-white text-slate-800 hover:bg-slate-50",
        variant === "ghost" && "text-slate-600 hover:bg-slate-100",
        variant === "danger" && "border border-red-200 bg-white text-red-700 hover:bg-red-50",
        className,
      )}
    >
      {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
      {children}
    </button>
  );
}

const TONE: Record<Tone, string> = {
  good: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  warn: "bg-amber-50 text-amber-800 ring-amber-200",
  bad: "bg-red-50 text-red-800 ring-red-200",
  muted: "bg-slate-100 text-slate-600 ring-slate-200",
  info: "bg-indigo-50 text-indigo-800 ring-indigo-200",
};
export function Badge({ tone = "muted", children, className, title }: { tone?: Tone; children: ReactNode; className?: string; title?: string }) {
  return <span title={title} className={cx("inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium ring-1 ring-inset", TONE[tone], className)}>{children}</span>;
}

export function StatusIcon({ status, className = "h-3.5 w-3.5" }: { status: LineStatus; className?: string }) {
  const t = STATUS_TONE[status];
  if (status === "MISSING_LINE") return <CircleDashed className={cx(className, "text-slate-400")} aria-label={STATUS_LABEL[status]} />;
  if (status === "DISQUALIFIED") return <CircleSlash className={cx(className, "text-red-600")} aria-label={STATUS_LABEL[status]} />;
  if (t === "good") return <CheckCircle2 className={cx(className, "text-emerald-600")} aria-label={STATUS_LABEL[status]} />;
  if (t === "info") return <Info className={cx(className, "text-indigo-600")} aria-label={STATUS_LABEL[status]} />;
  if (t === "bad") return <XCircle className={cx(className, "text-red-600")} aria-label={STATUS_LABEL[status]} />;
  return <AlertTriangle className={cx(className, "text-amber-600")} aria-label={STATUS_LABEL[status]} />;
}

export function StatusBadge({ status }: { status: LineStatus }) {
  return <Badge tone={STATUS_TONE[status]}><StatusIcon status={status} className="h-3 w-3" />{STATUS_LABEL[status]}</Badge>;
}

export function Card({ children, className, title, action, subtitle }: { children: ReactNode; className?: string; title?: ReactNode; subtitle?: ReactNode; action?: ReactNode }) {
  return (
    <section className={cx("rounded-lg border border-slate-200 bg-white", className)}>
      {(title || action) && (
        <header className="flex items-start justify-between gap-3 border-b border-slate-100 px-4 py-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
            {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
          </div>
          {action}
        </header>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: ReactNode }[]; value: T; onChange: (t: T) => void }) {
  return (
    <div className="flex gap-1 border-b border-slate-200">
      {tabs.map((t) => (
        <button key={t.id} onClick={() => onChange(t.id)}
          className={cx("-mb-px border-b-2 px-3 py-2 text-sm font-medium", value === t.id ? "border-indigo-600 text-indigo-700" : "border-transparent text-slate-500 hover:text-slate-800")}>
          {t.label}
        </button>
      ))}
    </div>
  );
}

/** Clickable rule/doc reference: opens the cited text in place. */
export function CitationChip({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  const c = resolveCitation(id);
  return (
    <span ref={ref} className="relative inline-block align-baseline">
      <button onClick={(e) => { e.stopPropagation(); setOpen((o) => !o); }} aria-label={`Source: ${c.title}`} title={`Source: ${c.title}`} className="mx-0.5 inline-flex h-4 w-4 items-center justify-center rounded-full align-text-bottom text-slate-400 hover:bg-slate-100 hover:text-slate-900">
        <Info className="h-3.5 w-3.5" />
      </button>
      {open && (
        <span className="absolute left-0 top-6 z-40 block w-80 rounded-md border border-slate-200 bg-white p-3 text-left text-xs leading-relaxed text-slate-700 shadow-lg">
          <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-400">{c.kind} · {c.id}</span>
          <span className="mt-0.5 block font-semibold text-slate-900">{c.title}</span>
          <span className="mt-1 block">{c.text}</span>
        </span>
      )}
    </span>
  );
}
export function Citations({ ids }: { ids: string[] }) {
  if (!ids?.length) return null;
  return <span className="inline">{ids.map((id) => <CitationChip key={id} id={id} />)}</span>;
}

/** Renders text, turning inline [RULE-XX-00] style references into chips. */
export function CitedText({ text }: { text: string }) {
  const parts = text.split(/(\[?(?:RULE|DOC|DEF)-[A-Z0-9-]+\]?)/g);
  return <>{parts.map((p, i) => (/^\[?(RULE|DOC|DEF)-/.test(p) ? <CitationChip key={i} id={p.replace(/[[\]]/g, "")} /> : <span key={i}>{p}</span>))}</>;
}

export function Drawer({ open, onClose, title, children, width = "w-[560px]" }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; width?: string }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-slate-900/20" onClick={onClose} />
      <aside className={cx("relative flex h-full max-w-full flex-col bg-white shadow-xl", width)}>
        <header className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
          <div className="text-sm font-semibold text-slate-900">{title}</div>
          <button onClick={onClose} className="rounded p-1 text-slate-500 hover:bg-slate-100" aria-label="Close"><X className="h-4 w-4" /></button>
        </header>
        <div className="flex-1 overflow-y-auto p-5">{children}</div>
      </aside>
    </div>
  );
}

export function Modal({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-6">
      <div className="absolute inset-0 bg-slate-900/30" onClick={onClose} />
      <div className="relative flex max-h-full w-[820px] max-w-full flex-col rounded-lg bg-white shadow-xl">
        <header className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
          <div className="text-sm font-semibold text-slate-900">{title}</div>
          <button onClick={onClose} className="rounded p-1 text-slate-500 hover:bg-slate-100" aria-label="Close"><X className="h-4 w-4" /></button>
        </header>
        <div className="flex-1 overflow-y-auto p-5">{children}</div>
        {footer && <footer className="flex justify-end gap-2 border-t border-slate-200 px-5 py-3">{footer}</footer>}
      </div>
    </div>
  );
}

export function Elapsed({ since }: { since: number }) {
  const [t, setT] = useState(() => Date.now());
  useEffect(() => { const i = setInterval(() => setT(Date.now()), 200); return () => clearInterval(i); }, []);
  return <span className="tabular-nums">{((t - since) / 1000).toFixed(1)}s</span>;
}

export function SourceTag({ source, model, ms }: { source?: "live" | "snapshot"; model?: string; ms?: number }) {
  if (!source) return null;
  return (
    <Badge tone={source === "live" ? "info" : "muted"} title={`${source === "live" ? "Claude ran just now on this laptop" : "Saved output of a real Claude run"}${model ? ` · ${model}` : ""}`}>
      {source === "live" ? "Read live" : "From saved run"}{ms ? ` · ${(ms / 1000).toFixed(0)}s` : ""}
    </Badge>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-6 py-10 text-center text-sm text-slate-500">{children}</div>;
}

export function ErrorNote({ children }: { children: ReactNode }) {
  return <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{children}</div>;
}

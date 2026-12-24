"use client";
import { useMemo, useState, type ReactNode } from "react";
import { Bot, ChevronRight, FileSpreadsheet, FileText, Image as ImageIcon, Mail, MessageCircle, Paperclip, Phone, Sparkles, Upload } from "lucide-react";
import { SKU_BY_ID, VENDORS } from "@/data/company-seed";
import { fileUrl, VENDOR_FILES } from "@/data/vendor-files";
import type { ClarifyDraft, Extraction } from "@/lib/ai/schemas";
import { FLAG_LABEL } from "@/lib/kg";
import { OPEN_STATUSES } from "@/lib/normalize";
import { shrinkImage } from "@/lib/image-resize";
import { callApi, useWorkspace } from "@/lib/store";
import { rate, secs } from "@/lib/format";
import type { Vendor } from "@/lib/types";
import { Badge, Button, Drawer, Elapsed, ErrorNote, Modal, SourceTag, cx } from "./ui";
import { NextButton, PageHeader } from "./Shell";

type Ch = "email" | "whatsapp" | "call";
interface Msg { from: "us" | "them"; ch: Ch; at: string; text: string; subject?: string; attachment?: boolean }

// The outreach itself is stubbed (no real email/WhatsApp sending); the vendor files are real and read live.
const THREADS: Record<string, Msg[]> = {
  "VND-BENGAL": [
    { from: "us", ch: "email", at: "16 Dec", subject: "RFQ: Q1 FY27 corrugated cartons — 30 items", text: "Dear Bengal team, please quote delivered, ex-GST rates for the 30 items attached (Plant 1 & Plant 2, Howrah) by 22 Dec." },
    { from: "them", ch: "email", at: "19 Dec", subject: "Re: RFQ: Q1 FY27 corrugated cartons", text: "Dear Sir, PFA our quotation for Q1 FY27 as per your list. Regards, Bengal Corrugators.", attachment: true },
  ],
  "VND-EASTERN": [
    { from: "us", ch: "email", at: "16 Dec", subject: "RFQ: Q1 FY27 corrugated cartons — 30 items", text: "Dear Eastern Packwell team, please quote for the 30 items attached by 22 Dec." },
    { from: "us", ch: "whatsapp", at: "18 Dec", text: "Hello sir, we've emailed our Q1 carton RFQ to you — 30 items, closing 22 Dec. You missed last quarter's, would love your rates this time 🙏" },
    { from: "them", ch: "whatsapp", at: "18 Dec", text: "Got it, will send by Monday." },
    { from: "them", ch: "email", at: "21 Dec", subject: "Proposal — Company A Q1 FY27", text: "Please find our detailed proposal attached. Kindly note the commercial terms on page 3.", attachment: true },
  ],
  "VND-SURYA": [
    { from: "us", ch: "email", at: "16 Dec", subject: "RFQ: Q1 FY27 corrugated cartons — 30 items", text: "Dear Surya team, please quote for the 30 items attached by 22 Dec." },
    { from: "us", ch: "call", at: "18 Dec", text: "Called the sales office — they hadn't seen the email. Re-sent; they'll quote." },
    { from: "them", ch: "email", at: "22 Dec", subject: "Offer letter — Q1 FY27", text: "Kindly find our offer attached. We are unable to offer the die-cut display trays at present.", attachment: true },
  ],
  "VND-GANESH": [
    { from: "us", ch: "whatsapp", at: "16 Dec", text: "Namaste 🙏 Company A carton RFQ for Q1 — 30 items, list attached. Please send your rates by 22 Dec." },
    { from: "them", ch: "whatsapp", at: "21 Dec", text: "Rates sir 🙏", attachment: true },
  ],
  "VND-HOOGHLY": [
    { from: "us", ch: "email", at: "16 Dec", subject: "RFQ: Q1 FY27 corrugated cartons — 30 items", text: "Dear Hooghly team, please quote for the 30 items attached by 22 Dec." },
    { from: "us", ch: "call", at: "22 Dec", text: "Buyer called the GM Sales (“email I don't check much”): ₹42/kg 5-ply, ₹38/kg 3-ply, display trays “same as last year”, freight extra beyond 40 km.", attachment: true },
    { from: "them", ch: "whatsapp", at: "22 Dec", text: "Namaskar. Export desk rates as discussed: Butter Cookies USD 312/1000, Choco Wafers USD 298/1000, Bhujia USD 326/1000, 7-ply export USD 605/1000. Freight extra as per call. Rates valid Q1.", attachment: true },
  ],
};
const GANESH_REPLY = "Namaste sir 🙏 Marie 250 ka rate 17.90 hai, photo mein smudge ho gaya tha. Premium Rusk 300 wala 33.40 sahi hai. Freight hamara nahi hai, godown se aapka gaadi uthayega.";

const vendorCh = (v: Vendor): Ch => (v.preferred_channel === "email" ? "email" : v.preferred_channel === "whatsapp" ? "whatsapp" : "call");
const FileIcon = ({ name }: { name: string }) =>
  /\.(xlsx|csv)$/.test(name) ? <FileSpreadsheet className="h-4 w-4" /> : /\.(jpg|png)$/.test(name) ? <ImageIcon className="h-4 w-4" /> : <FileText className="h-4 w-4" />;

const FORMAT: Record<string, string> = {
  "VND-BENGAL": "Excel, in their own layout", "VND-EASTERN": "PDF, with a discount in the footnote", "VND-SURYA": "Word letter, prices inside paragraphs",
  "VND-GANESH": "Phone photo of a rate card", "VND-HOOGHLY": "Phone call and a WhatsApp message",
};

export function Stage2Vendors() {
  const { runs, setRun, saveExtraction, derived } = useWorkspace();
  const [sel, setSel] = useState<string | null>(null);
  const [sandbox, setSandbox] = useState(false);
  const anyRunning = VENDORS.some((v) => runs[`extract:${v.vendor_id}`]?.status === "running");
  const allRead = derived.extractedVendorIds.length === VENDORS.length;
  const selected = VENDORS.find((v) => v.vendor_id === sel);

  async function runVendor(v: Vendor) {
    const key = `extract:${v.vendor_id}`;
    setRun(key, { status: "running", startedAt: Date.now() });
    const r = await callApi<Extraction>("/api/extract", { vendorId: v.vendor_id });
    if (!r.ok || !r.data) return setRun(key, { status: "error", startedAt: 0, error: r.error });
    setRun(key, undefined);
    saveExtraction(v.vendor_id, { extraction: r.data, quality: r.quality, model: r.model ?? "", durationMs: r.durationMs ?? 0, at: r.at ?? new Date().toISOString(), source: "live" });
  }

  return (
    <div className="mx-auto max-w-3xl pb-16 pt-8">
      <PageHeader title="Five vendors replied, each in their own way" sub={allRead ? "We read every price, questionnaire answer and certificate. Click a vendor to see the conversation." : "Next, the AI reads every price, questionnaire answer and certificate."} />
      <ul className="divide-y divide-slate-200 border-y border-slate-200">
        {VENDORS.map((v) => <VendorRow key={v.vendor_id} v={v} onClick={() => setSel(v.vendor_id)} />)}
      </ul>
      <div className="mt-10 flex items-center justify-between">
        <button onClick={() => setSandbox(true)} className="text-sm text-slate-500 underline-offset-4 hover:text-slate-900 hover:underline">Try your own quote</button>
        {allRead ? <NextButton next={3} label="Compare prices" />
          : <Button variant="primary" live onClick={() => Promise.all(VENDORS.filter((v) => !derived.extractedVendorIds.includes(v.vendor_id)).map(runVendor))} loading={anyRunning}>Read the quotes</Button>}
      </div>

      <Drawer open={!!selected} onClose={() => setSel(null)} width="w-[720px]" title={selected?.vendor_name}>
        {selected && <Conversation key={selected.vendor_id} v={selected} onRead={runVendor} />}
      </Drawer>
      <SandboxModal open={sandbox} onClose={() => setSandbox(false)} />
    </div>
  );
}

function useVendorState(v: Vendor) {
  const { extractions, runs, derived } = useWorkspace();
  const rec = extractions[v.vendor_id];
  const run = runs[`extract:${v.vendor_id}`];
  const mine = derived.lines.filter((l) => l.vendor_id === v.vendor_id);
  const open = mine.filter((l) => OPEN_STATUSES.includes(l.status));
  return { rec, run, mine, open };
}

function VendorRow({ v, onClick }: { v: Vendor; onClick: () => void }) {
  const { rec, run, mine } = useVendorState(v);
  const read = mine.filter((l) => l.is_quoted).length;
  return (
    <li>
      <button onClick={onClick} className="flex w-full items-center gap-4 px-2 py-5 text-left hover:bg-slate-50">
        <span className="text-slate-400"><FileIcon name={v.sample_file} /></span>
        <span className="flex-1">
          <span className="block text-base font-medium text-slate-900">{v.vendor_name}</span>
          <span className="block text-sm text-slate-500">{FORMAT[v.vendor_id]}. Questionnaire{VENDOR_FILES[v.vendor_id].docs.length ? ` and ${VENDOR_FILES[v.vendor_id].docs.length} documents` : ", no documents"}.</span>
        </span>
        <span className="text-sm">
          {run?.status === "running" ? <span className="text-slate-600">Reading… <Elapsed since={run.startedAt} /></span>
            : run?.status === "error" ? <span className="text-red-700">Could not read it. Open to retry.</span>
            : !rec ? <span className="text-slate-400">Not read yet</span>
            : read === 30 ? <span className="text-slate-600">All 30 prices</span>
            : <span className="text-amber-700">{read} of 30 prices</span>}
        </span>
        <ChevronRight className="h-4 w-4 text-slate-300" />
      </button>
    </li>
  );
}

/* ---------- conversation ---------- */

function Line({ side, children }: { side: "left" | "right" | "center"; children: ReactNode }) {
  return <div className={cx("flex", side === "right" ? "justify-end" : side === "center" ? "justify-center" : "justify-start")}>{children}</div>;
}

function MessageView({ m, v }: { m: Msg; v: Vendor }) {
  const attachment = m.attachment && (
    <a href={`/sample-quotes/${v.sample_file}`} target="_blank" rel="noreferrer" className="mt-2 flex items-center gap-2 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 hover:border-indigo-300">
      <FileIcon name={v.sample_file} /><span className="truncate">{v.sample_file}</span><Paperclip className="ml-auto h-3 w-3 text-slate-400" />
    </a>
  );
  if (m.ch === "call") {
    return <Line side="center"><div className="flex max-w-lg items-center gap-2 rounded-full bg-slate-100 px-3 py-1.5 text-xs text-slate-600"><Phone className="h-3 w-3" />{m.text}<span className="text-slate-400">{m.at}</span>{m.attachment && <a className="text-indigo-700 underline" href={`/sample-quotes/${v.sample_file}`} target="_blank" rel="noreferrer">transcript</a>}</div></Line>;
  }
  const side = m.from === "us" ? "right" : "left";
  if (m.ch === "whatsapp") {
    const isPhoto = m.attachment && /\.(jpg|png)$/.test(v.sample_file);
    return (
      <Line side={side}>
        <div className={cx("max-w-md rounded-2xl px-3 py-2 text-sm shadow-sm", m.from === "us" ? "rounded-tr-sm bg-[#d9fdd3]" : "rounded-tl-sm bg-white ring-1 ring-slate-200")}>
          {isPhoto && (
            // eslint-disable-next-line @next/next/no-img-element
            <a href={`/sample-quotes/${v.sample_file}`} target="_blank" rel="noreferrer"><img src={`/sample-quotes/${v.sample_file}`} alt="Rate card photo" className="mb-1.5 h-48 rounded-lg object-cover" /></a>
          )}
          <div className="whitespace-pre-wrap text-slate-900">{m.text}</div>
          {!isPhoto && attachment}
          <div className="mt-0.5 flex items-center justify-end gap-1 text-[10px] text-slate-500"><MessageCircle className="h-2.5 w-2.5" />WhatsApp · {m.at}</div>
        </div>
      </Line>
    );
  }
  return (
    <Line side={side}>
      <div className={cx("w-[460px] max-w-full rounded-lg border px-3.5 py-2.5 text-sm", m.from === "us" ? "border-indigo-100 bg-indigo-50/60" : "border-slate-200 bg-white")}>
        <div className="flex items-center gap-1.5 text-[11px] text-slate-500"><Mail className="h-3 w-3" />{m.from === "us" ? `To ${v.vendor_name}` : `From ${v.vendor_name}`} · {m.at}</div>
        {m.subject && <div className="mt-0.5 font-medium text-slate-900">{m.subject}</div>}
        <div className="mt-1 whitespace-pre-wrap text-slate-700">{m.text}</div>
        {attachment}
      </div>
    </Line>
  );
}

function AiCard({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <Line side="center">
      <div className="w-[560px] max-w-full rounded-lg border border-indigo-200 bg-white px-4 py-3 text-sm shadow-sm">
        <div className="mb-1.5 flex items-center justify-between"><span className="flex items-center gap-1.5 text-xs font-medium text-indigo-700"><Bot className="h-3.5 w-3.5" />Claude</span>{aside}</div>
        {children}
      </div>
    </Line>
  );
}

function Conversation({ v, onRead }: { v: Vendor; onRead: (v: Vendor) => void }) {
  const { drafts, saveDraft, derived, runs, setRun, replies, saveReply, extractions, saveExtraction, logAudit } = useWorkspace();
  const { rec, run, mine, open } = useVendorState(v);
  const [showLines, setShowLines] = useState(false);
  const draft = drafts[v.vendor_id];
  const reply = replies[v.vendor_id];
  const draftRun = runs[`draft:${v.vendor_id}`];
  const replyRun = runs[`reply:${v.vendor_id}`];
  const reasons = useMemo(() => {
    const c: Record<string, number> = {};
    for (const l of open) for (const f of l.flags) c[f] = (c[f] ?? 0) + 1;
    return Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, 4);
  }, [open]);
  const t = rec?.extraction.terms;

  async function makeDraft() {
    const flaggedLines = derived.lines.filter((l) => l.vendor_id === v.vendor_id && OPEN_STATUSES.includes(l.status)).slice(0, 12).map((l) => ({
      sku_id: l.sku_id, product: SKU_BY_ID.get(l.sku_id)!.product_name, flags: l.flags,
      raw: l.raw_quoted_value == null ? l.raw_uom : `${l.raw_quoted_value} ${l.raw_uom}`, landed: l.effective_landed_inr,
    }));
    setRun(`draft:${v.vendor_id}`, { status: "running", startedAt: Date.now() });
    const r = await callApi<ClarifyDraft>("/api/clarify", { vendorId: v.vendor_id, flaggedLines });
    if (!r.ok || !r.data) return setRun(`draft:${v.vendor_id}`, { status: "error", startedAt: 0, error: r.error });
    setRun(`draft:${v.vendor_id}`, undefined);
    saveDraft(v.vendor_id, { draft: r.data, source: "live", at: r.at ?? new Date().toISOString() });
  }

  async function readReply() {
    const text = reply?.text ?? GANESH_REPLY;
    setRun(`reply:${v.vendor_id}`, { status: "running", startedAt: Date.now() });
    const fd = new FormData();
    fd.set("text", `WhatsApp reply from ${v.vendor_name} to the buyer's follow-up:\n${text}`);
    fd.set("vendorName", v.vendor_name);
    const r = await callApi<Extraction>("/api/extract", fd);
    if (!r.ok || !r.data) return setRun(`reply:${v.vendor_id}`, { status: "error", startedAt: 0, error: r.error });
    setRun(`reply:${v.vendor_id}`, undefined);
    const base = extractions[v.vendor_id];
    const changed = r.data.lines.filter((u) => {
      if (u.raw_value == null || u.raw_uom === "missing") return false;
      const old = base.extraction.lines.find((l) => l.sku_id === u.sku_id);
      return !old || old.raw_value !== u.raw_value || old.confidence < 0.85;
    });
    const lines = base.extraction.lines.map((l) => {
      const u = changed.find((x) => x.sku_id === l.sku_id);
      return u ? { ...u, source_location: `WhatsApp reply · ${u.source_location}` } : l;
    });
    saveExtraction(v.vendor_id, { ...base, extraction: { ...base.extraction, lines }, source: "live", at: r.at ?? new Date().toISOString() });
    saveReply(v.vendor_id, { text, at: new Date().toISOString(), applied: true, changed: changed.map((c) => `${SKU_BY_ID.get(c.sku_id)?.product_name.split(" (")[0]} is ₹${c.raw_value}`) });
    logAudit("vendor", v.vendor_id, "REPLY_APPLIED", { changed: changed.map((c) => `${c.sku_id}=${c.raw_value}`) }, "Claude (claude -p)");
  }

  const ch: Ch = draft?.draft.channel === "call_script" ? "call" : (draft?.draft.channel as Ch) ?? vendorCh(v);

  return (
    <div>
      <div className="space-y-4">
        {THREADS[v.vendor_id].map((m, i) => <MessageView key={i} m={m} v={v} />)}

        <Line side="left">
          <div className="rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm">
            <div className="text-slate-500">Also sent</div>
            {[{ file: VENDOR_FILES[v.vendor_id].questionnaire, label: "Questionnaire reply" }, ...VENDOR_FILES[v.vendor_id].docs].map((d) => <a key={d.file} href={fileUrl(d.file)} target="_blank" rel="noreferrer" className="mt-1 flex items-center gap-2 underline underline-offset-4"><FileIcon name={d.file} />{d.label}</a>)}
          </div>
        </Line>

        {/* Claude reads the quote */}
        {run?.status === "running" ? (
          <AiCard><span className="text-slate-600">Reading {v.sample_file}… <Elapsed since={run.startedAt} /></span></AiCard>
        ) : run?.status === "error" ? (
          <AiCard><ErrorNote>{run.error}</ErrorNote><Button size="sm" className="mt-2" live onClick={() => onRead(v)}>Try again</Button></AiCard>
        ) : !rec ? (
          <AiCard><div className="flex items-center justify-between gap-3"><span className="text-slate-600">Shall I read this quote?</span><Button size="sm" variant="primary" live onClick={() => onRead(v)}><Sparkles className="h-3.5 w-3.5" />Read quote</Button></div></AiCard>
        ) : (
          <AiCard>
            <div className="text-slate-900">I found <b>{mine.filter((l) => l.is_quoted).length} of 30 prices</b>.</div>
            {t && (
              <div className="mt-2 flex flex-wrap gap-1">
                <Badge>{{ delivered: "Freight included", extra_beyond_distance: "Freight extra", ex_works: "We collect", unclear: "Freight unclear" }[t.freight_basis]}</Badge>
                {t.payment_days != null && <Badge>{t.payment_days} days credit</Badge>}
                {t.plant2_surcharge_inr_per_box != null && <Badge tone="warn">Plant 2 +{rate(t.plant2_surcharge_inr_per_box)}/box</Badge>}
                {t.stereo_fee_per_sku_inr != null && <Badge tone="warn">Plate fee ₹{t.stereo_fee_per_sku_inr.toLocaleString("en-IN")}/item</Badge>}
                {t.rebate_pct != null && <Badge tone="info">{t.rebate_pct}% rebate above ₹{((t.rebate_threshold_inr ?? 0) / 1e7).toFixed(2)} Cr</Badge>}
              </div>
            )}
            <div className="mt-2 text-sm text-slate-600">
              {open.length ? <><span className="font-medium text-amber-700">{open.length} to check:</span> {reasons.map(([f, n]) => `${FLAG_LABEL[f as keyof typeof FLAG_LABEL].toLowerCase()} (${n})`).join(", ")}.</> : <span className="font-medium text-emerald-700">Every price passed our checks.</span>}
            </div>
            <button onClick={() => setShowLines(true)} className="mt-2 text-sm font-medium underline underline-offset-4">See every price I read</button>
          </AiCard>
        )}

        {/* Follow-up */}
        {rec && open.length > 0 && !draft && (
          <AiCard>
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-600">Shall I write to {v.short_name} to clear these up?</span>
              <Button size="sm" live onClick={makeDraft} loading={draftRun?.status === "running"}><Sparkles className="h-3.5 w-3.5" />Write it</Button>
            </div>
            {draftRun?.status === "running" && <div className="mt-1 text-xs text-slate-500">Writing… <Elapsed since={draftRun.startedAt} /></div>}
            {draftRun?.status === "error" && <div className="mt-2"><ErrorNote>{draftRun.error}</ErrorNote></div>}
          </AiCard>
        )}
        {draft && (
          <>
            {ch === "call" ? (
              <Line side="right">
                <div className="w-[520px] max-w-full rounded-lg border border-indigo-100 bg-indigo-50/60 px-3.5 py-2.5 text-sm">
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500"><Phone className="h-3 w-3" />Call script for the buyer · drafted by Claude</div>
                  <div className="mt-1 max-h-60 overflow-y-auto whitespace-pre-wrap text-slate-700">{draft.draft.message}</div>
                </div>
              </Line>
            ) : (
              <MessageView v={v} m={{ from: "us", ch, at: "today · draft by Claude", subject: draft.draft.subject ?? undefined, text: draft.draft.message }} />
            )}
            {v.vendor_id === "VND-GANESH" && !reply && (
              <Line side="center"><Button size="sm" onClick={() => saveReply(v.vendor_id, { text: GANESH_REPLY, at: new Date().toISOString(), applied: false, changed: [] })}>Simulate the vendor&apos;s reply</Button></Line>
            )}
          </>
        )}

        {/* Vendor reply (Ganesh demo) */}
        {reply && (
          <>
            <MessageView v={v} m={{ from: "them", ch: "whatsapp", at: "today", text: reply.text }} />
            {!reply.applied ? (
              <AiCard>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-600">Update the quote from this reply?</span>
                  <Button size="sm" variant="primary" live onClick={readReply} loading={replyRun?.status === "running"}><Sparkles className="h-3.5 w-3.5" />Read reply</Button>
                </div>
                {replyRun?.status === "running" && <div className="mt-1 text-xs text-slate-500">Reading… <Elapsed since={replyRun.startedAt} /></div>}
                {replyRun?.status === "error" && <div className="mt-2"><ErrorNote>{replyRun.error}</ErrorNote></div>}
              </AiCard>
            ) : (
              <AiCard><span className="text-emerald-700">Updated from the reply: {reply.changed.join(", ") || "nothing new"}. Checked again.</span></AiCard>
            )}
          </>
        )}
      </div>

      {rec && <LinesDrawer open={showLines} onClose={() => setShowLines(false)} v={v} />}
    </div>
  );
}

function LinesDrawer({ open, onClose, v }: { open: boolean; onClose: () => void; v: Vendor }) {
  const { extractions, derived } = useWorkspace();
  if (!open) return null;
  const ex = extractions[v.vendor_id].extraction;
  return (
    <Drawer open onClose={onClose} title={`Every price read from ${v.vendor_name}`} width="w-[980px]">
      <table className="w-full text-xs">
        <thead className="sticky top-0 bg-white"><tr className="text-left text-slate-500"><th className="py-1">Item</th><th>Written as</th><th className="text-right">Value</th><th>Unit</th><th className="text-right">₹ a box, delivered</th><th>Sure?</th><th>Where in the file</th></tr></thead>
        <tbody>
          {ex.lines.map((l) => {
            const n = derived.lines.find((x) => x.vendor_id === v.vendor_id && x.sku_id === l.sku_id);
            return (
              <tr key={l.sku_id} className="border-t border-slate-100 align-top">
                <td className="py-1.5 text-slate-900">{SKU_BY_ID.get(l.sku_id)?.product_name}</td>
                <td className="text-slate-600">{l.document_label}</td>
                <td className="tabular text-right">{l.raw_value ?? "—"}{l.alternative_readings.length > 0 && <span className="ml-1 text-amber-700" title="Other plausible readings">({l.alternative_readings.join(" / ")}?)</span>}</td>
                <td className="text-slate-600">{l.raw_uom.replaceAll("_", " ")}{l.raw_currency === "USD" ? " (USD)" : ""}</td>
                <td className="tabular text-right font-medium">{rate(n?.effective_landed_inr)}</td>
                <td className={cx("tabular", l.confidence < 0.85 ? "font-semibold text-amber-700" : "text-slate-500")}>{Math.round(l.confidence * 100)}%</td>
                <td className="text-slate-500" title={l.source_excerpt}>{l.source_location}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {ex.footnotes.length > 0 && (
        <div className="mt-4 rounded-md bg-amber-50 p-3 text-xs text-amber-900">
          <div className="font-semibold">Fine print Claude found</div>
          <ul className="mt-1 list-disc pl-4">{ex.footnotes.map((f, i) => <li key={i}>{f.text} <span className="text-amber-700">({f.location})</span></li>)}</ul>
        </div>
      )}
    </Drawer>
  );
}

function SandboxModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { runs, setRun } = useWorkspace();
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState("");
  const [result, setResult] = useState<{ ex: Extraction; ms?: number; model?: string } | null>(null);
  const run = runs["sandbox"];
  if (!open) return null;

  async function go() {
    const fd = new FormData();
    if (file) fd.set("file", await shrinkImage(file));
    else fd.set("text", text);
    fd.set("vendorName", "New vendor");
    setRun("sandbox", { status: "running", startedAt: Date.now() });
    setResult(null);
    const r = await callApi<Extraction>("/api/extract", fd);
    if (!r.ok || !r.data) return setRun("sandbox", { status: "error", startedAt: 0, error: r.error });
    setRun("sandbox", undefined);
    setResult({ ex: r.data, ms: r.durationMs, model: r.model });
  }
  const quoted = result?.ex.lines.filter((l) => l.raw_uom !== "missing") ?? [];

  return (
    <Modal open onClose={onClose} title="Try your own quote" footer={<Button variant="primary" live disabled={!file && !text.trim()} onClick={go} loading={run?.status === "running"}><Sparkles className="h-3.5 w-3.5" />Read it</Button>}>
      <p className="text-sm text-slate-600">Drop a photo, PDF, Excel or Word file — or paste a WhatsApp message. Claude maps it to the 30 items. It doesn&apos;t touch this event.</p>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <label className="flex h-24 cursor-pointer flex-col items-center justify-center rounded-md border border-dashed border-slate-300 text-xs text-slate-500 hover:bg-slate-50">
          <Upload className="mb-1 h-4 w-4" />{file ? file.name : "Choose a file"}
          <input type="file" className="hidden" accept=".jpg,.jpeg,.png,.webp,.pdf,.xlsx,.xls,.csv,.docx,.txt" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setText(""); }} />
        </label>
        <textarea value={text} onChange={(e) => { setText(e.target.value); setFile(null); }} placeholder="…or paste: “Marie 250 – 18.20/box, Cream cracker 400 – 21 rs, freight extra”" className="h-24 resize-none rounded-md border border-slate-300 px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none" />
      </div>
      {run?.status === "running" && <div className="mt-3 text-xs text-slate-500">Claude is reading… <Elapsed since={run.startedAt} /></div>}
      {run?.status === "error" && <div className="mt-3"><ErrorNote>{run.error}</ErrorNote></div>}
      {result && (
        <div className="mt-4">
          <div className="flex items-center gap-2 text-xs text-slate-600"><SourceTag source="live" model={result.model} ms={result.ms} />Matched {quoted.length} item(s){result.ms ? ` in ${secs(result.ms)}` : ""}. Freight: <b>{result.ex.terms.freight_basis.replaceAll("_", " ")}</b></div>
          {quoted.length > 0 && (
            <table className="mt-2 w-full text-xs">
              <thead><tr className="text-left text-slate-500"><th className="py-1">Our item</th><th>They wrote</th><th className="text-right">Value</th><th>Unit</th><th>Sure?</th></tr></thead>
              <tbody>
                {quoted.map((l) => (
                  <tr key={l.sku_id} className="border-t border-slate-100">
                    <td className="py-1">{SKU_BY_ID.get(l.sku_id)?.product_name}</td><td className="text-slate-600">{l.document_label}</td>
                    <td className="tabular text-right">{l.raw_value ?? "—"}</td><td>{l.raw_uom.replaceAll("_", " ")}</td>
                    <td className={cx("tabular", l.confidence < 0.85 && "font-semibold text-amber-700")}>{Math.round(l.confidence * 100)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </Modal>
  );
}

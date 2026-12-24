"use client";
import { useMemo } from "react";
import { Download, Printer } from "lucide-react";
import { when } from "@/lib/format";
import { memoHtml, MEMO_CSS } from "@/lib/memo";
import { Button, Modal } from "./ui";

export function MemoModal({ open, onClose, build, blocked, approvedAt, onApprove }: { open: boolean; onClose: () => void; build: () => string; blocked: number; approvedAt?: string; onApprove: () => void }) {
  const md = useMemo(() => (open ? build() : ""), [open, build]);
  if (!open) return null;
  const html = memoHtml(md);
  const download = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([md], { type: "text/markdown" }));
    a.download = "award-memo-RFX-CA-2027-Q1-COR.md";
    a.click();
  };
  const print = () => {
    const w = window.open("", "_blank");
    if (!w) return;
    w.document.write(`<!doctype html><html><head><title>Award memo</title><style>body{font-family:system-ui,sans-serif;max-width:760px;margin:32px auto;padding:0 24px}${MEMO_CSS}</style></head><body>${html}</body></html>`);
    w.document.close();
    w.focus();
    w.print();
  };
  return (
    <Modal open onClose={onClose} title="Approval note for the CFO"
      footer={<><Button variant="ghost" onClick={download}><Download className="h-4 w-4" />Download</Button><Button variant="ghost" onClick={print}><Printer className="h-4 w-4" />Print</Button>{approvedAt ? <span className="self-center text-base font-medium text-emerald-700">Approved {when(approvedAt)}</span> : <Button variant="primary" disabled={blocked > 0} title={blocked ? "Settle the open checks first" : undefined} onClick={onApprove}>{blocked ? `${blocked} checks left before you can approve` : "Approve this award"}</Button>}</>}>
      <style>{`.memo ${MEMO_CSS.replace(/}(?=[a-z])/g, "} .memo ")}`}</style>
      <div className="memo" dangerouslySetInnerHTML={{ __html: html }} />
      <p className="mt-4 text-[11px] text-slate-400">The numbers come from the prices you compared and update when you change one. Only the quoted findings are written by AI.</p>
    </Modal>
  );
}

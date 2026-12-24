"use client";
import { useState } from "react";
import { Composer, form, post } from "@/engine/ui";
export function ReplyBox({ token }: { token: string }) {
  const [sent, setSent] = useState(0);
  return <>
    {sent > 0 && <p role="status" className="mb-3 rounded-lg bg-emerald-50 px-4 py-3 text-emerald-900">Thank you, we have it. You can send more or a correction any time.</p>}
    <Composer label="Your reply" rows={4} send="Send reply" placeholder="Item 1 is 17.40 a box, freight extra…" onSend={async (t, f) => { await post(`/api/reply/${token}`, form(t, f)); setSent((n) => n + 1); }} />
  </>;
}

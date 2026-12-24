// Server only. Everything a button in the app can do, and what the app shows afterwards.
import { answerQuestion, runAward } from "@/flow/advise";
import { evaluate } from "@/flow/award";
import { readAll, write } from "@/flow/db";
import { forget, isLive, readAnswers, readQuote, readRfx, run } from "@/flow/read";
import { makeChecks } from "@/flow/rules";
import { change, load, reset } from "@/flow/store";
import { ONLINE, type Act } from "@/flow/online";
import type { Doc, Question } from "@/flow/types";

const strip = (d: Doc) => ({ ...d, text: undefined, open: undefined, ...(d.state === "reading" && !isLive(d.id) ? { state: "failed" as const, error: "This stopped when the app restarted. Read it again." } : {}) });
const noAi = (q: Question): Question => (/^rule:\d+$/.test(q.key) ? { ...q, input: undefined, options: q.options.filter((o) => o.value === "skip"), why: `${q.why} Choosing a meaning needs the AI, which is off here.` } : q);
export async function view() {
  const st = load(), ev = await evaluate(st);
  return { rfx: st.rfx && strip(st.rfx), quotes: st.quotes.map(strip), checks: st.checks, checking: st.checking, settings: st.settings, qa: st.qa, result: st.result, stale: !!st.result && st.result.hash !== ev.hash, tables: ev.db, questions: ONLINE ? ev.questions.map(noAi) : ev.questions, offers: ev.offers, verdicts: ev.checks };
}

const wait = async () => { for (let i = 0; i < 600; i++) { const s = load(); if (s.rfx?.state === "failed" || !s.rfx) throw new Error("The RFx has to be read first."); if (s.rfx.state === "done" && !s.checking) return; await new Promise((r) => setTimeout(r, 500)); } throw new Error("The RFx is not ready."); };
export const startQuote = (d: Doc) => void run(d, async (x) => { await wait(); await readQuote(x); });
export const startRfx = (d: Doc) => void run(d, async (x) => { await readRfx(x); await makeChecks(); });
export async function act(b: Act) {
  const st = load();
  if (b.do === "answer" && b.key && b.value != null) {
    const key = b.key, value = String(b.value).trim().slice(0, 400), open = [st.rfx, ...st.quotes].flatMap((d) => d?.open ?? []).find((o) => o.key === key); if (!value) throw new Error("Type an answer first.");
    const typed = !["hold", "ok", "out"].includes(value) && (/^(noprice|charge):/.test(key) || (open?.input && !open.options.some((o) => o.value === value))), n = Number(value.replace(/[₹,\s]/g, "")); if (typed && !(Number.isFinite(n) && n >= 0)) throw new Error("Type a number.");
    if (open && value !== "hold") await write(open.options.find((o) => o.value === value)?.sql ?? open.input!.replaceAll("{n}", String(n)).split("\n"));
    change((s) => { s.answers[key] = typed ? String(n) : value; });
    const no = key.match(/^rule:(\d+)$/)?.[1];
    if (no && value !== "skip") void (async () => { await makeChecks(Number(no)); const db = await readAll(); await Promise.all(load().quotes.filter((d) => d.state === "done").map((d) => readAnswers(d, db.rfx_items, db.rfx_rules, Number(no)).catch(() => {}))); })();
  } else if (b.do === "run") await runAward();
  else if (b.do === "ask" && b.text?.trim()) void answerQuestion(b.text.trim().slice(0, 500));
  else if (b.do === "settings" && b.settings) change((s) => { for (const [k, lo, hi] of [["max_share", 20, 100], ["price_alert", 1, 100], ["money_cost", 0, 50]] as const) { const v = Number(b.settings![k]); if (Number.isFinite(v)) s.settings[k] = Math.min(hi, Math.max(lo, v)); } });
  else if (b.do === "remove" && b.id) { const d = st.quotes.find((x) => x.id === b.id); if (d && !isLive(d.id)) await forget(d); }
  else if (b.do === "again" && b.id) { if (st.rfx?.id === b.id) startRfx(st.rfx); else { const d = st.quotes.find((x) => x.id === b.id); if (d) startQuote(d); } }
  else if (b.do === "checks") void makeChecks();
  else if (b.do === "reset") { if ([st.rfx, ...st.quotes].some((d) => d && isLive(d.id))) throw new Error("Wait until the reading is finished."); reset(); }
  else throw new Error("Unknown action");
}
/** Online: only what needs no AI. */
export async function actOnline(b: Act) {
  if (b.do === "view") return;
  if (!["answer", "settings", "run"].includes(b.do) || (/^rule:\d+$/.test(b.key ?? "") && b.value !== "skip")) throw new Error("This needs the AI, which is off in the online copy.");
  await act(b);
}

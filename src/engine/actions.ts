// Server only. Everything a buyer, a vendor or another app can do to an RFx.
import * as ai from "./ai";
import { compare } from "./compute";
import { runSql, type Table } from "./db";
import { blankReply, change, load, newId, putFile } from "./store";
import type { Copilot, Item, RfxEvent, SqlPlan } from "./types";

const now = () => new Date().toISOString();
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 400);
const nextId = (prefix: string, used: string[]) => { let i = 1; while (used.includes(`${prefix}${i}`)) i++; return `${prefix}${i}`; };
const toNum = (v: unknown) => { const x = typeof v === "number" ? v : parseFloat(String(v ?? "").replace(/[^\d.-]/g, "")); return Number.isFinite(x) ? x : null; };

/** Lines that would tell vendors something they must not know. Checked in code, on every change. */
function leaks(text: string, ev: RfxEvent) {
  const t = text.toLowerCase();
  if (ev.vendors.some((v) => t.includes(v.name.toLowerCase()))) return true;
  if (/\b(we|was|were|last) (paid|pay|spent)\b|last (quarter|year|time|month)[’']?s? (price|spend|rate|total|cost)|target price|our budget/i.test(text)) return true;
  if (ev.rules.max_share_pct != null && new RegExp(`\\b${ev.rules.max_share_pct}\\s?(%|percent)`).test(text) && /vendor|supplier|share|spend/i.test(text)) return true;
  return false;
}
const safe = (text: string, ev: RfxEvent) => text.split(/(?<=[.!?])\s+(?=[A-Z])/).filter((s) => !leaks(s, ev)).join(" ");

async function applyCopilot(id: string, c: Copilot) {
  // Rows are copied by code, so a number from the buyer's file is never retyped by the AI.
  const imported: Omit<Item, "id">[] = [];
  if (c.import_items) {
    const m = c.import_items, ev = load(id)!, file = ev.library.find((f) => f.name === m.file || f.label === m.file);
    const sheets = file ? await ai.sheetRows(id, file.name) : [];
    const rows = (sheets.find((s) => s.name === m.sheet) ?? sheets[0])?.rows ?? [];
    const col = (l: string) => { let n = 0; for (const ch of l.toUpperCase()) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
    for (let r = m.first_row; r <= Math.min(m.last_row, rows.length); r++) {
      const row = rows[r - 1], at = (l: string | null) => (l ? row[col(l)] : undefined);
      if (m.skip_rows.includes(r) || !row || !String(at(m.name) ?? "").trim()) continue;
      const header = m.first_row > 1 ? rows[m.first_row - 2] : [];
      imported.push({ name: String(at(m.name)).trim(), spec: m.spec.map((l) => (String(at(l) ?? "").trim() ? `${String(header?.[col(l)] ?? "").trim()} ${String(at(l)).trim()}`.trim() : "")).filter(Boolean).join(", "), qty: toNum(at(m.qty)), unit: String(at(m.unit) ?? "").trim() || m.unit_word, group: String(at(m.group) ?? "").trim() || null, last_price: toNum(at(m.last_price)), unit_weight_kg: toNum(at(m.unit_weight_kg)), source: `${file!.label}, row ${r}` });
    }
  }
  change(id, (ev) => {
    const { rfx } = ev, before = JSON.stringify([rfx.items, rfx.questions]);
    if (c.rules) {
      const r = c.rules;
      if (r.currency) ev.rules.currency = r.currency.toUpperCase();
      for (const f of r.fx) ev.rules.fx[f.currency.toUpperCase()] = f.rate;
      if (r.max_share_pct != null) ev.rules.max_share_pct = r.max_share_pct > 0 && r.max_share_pct < 100 ? r.max_share_pct : null;
      if (r.min_score != null) ev.rules.min_score = r.min_score || null;
      ev.rules.notes = [...new Set([...ev.rules.notes, ...r.notes])];
    }
    for (const v of c.add_vendors) if (!ev.vendors.some((x) => x.name.toLowerCase() === v.name.toLowerCase())) { const vid = nextId("V", ev.vendors.map((x) => x.id)); ev.vendors.push({ id: vid, ...v, token: newId(8) }); ev.replies[vid] = blankReply(); }
    for (const v of c.remove_vendor_ids) if (!ev.replies[v]?.read) ev.vendors = ev.vendors.filter((x) => x.id !== v);
    const add = (i: Omit<Item, "id">) => rfx.items.push({ id: nextId("I", rfx.items.map((x) => x.id)), ...i });
    for (const i of imported) if (!rfx.items.some((x) => x.source === i.source)) add(i);
    for (const i of c.add_items) add({ ...i, last_price: null, source: "You said" });
    const more = (i: Item, t: string) => { if (!i.spec.includes(t)) i.spec = [i.spec.replace(/\.+$/, ""), t].filter(Boolean).join(". "); };
    for (const u of c.update_items) for (const i of rfx.items) if (u.item_ids.includes(i.id)) {
      if (u.name) i.name = u.name; if (u.spec) i.spec = u.spec; if (u.add_to_spec) more(i, u.add_to_spec);
      if (u.qty != null) i.qty = u.qty; if (u.unit) i.unit = u.unit; if (u.group) i.group = u.group;
    }
    for (const u of c.add_to_spec_by_row) for (const i of rfx.items) if (c.import_items && u.rows.some((r) => i.source.endsWith(`, row ${r}`))) more(i, u.add_to_spec);
    rfx.items = rfx.items.filter((i) => !c.remove_item_ids.includes(i.id));
    if (c.title) rfx.title = c.title;
    if (c.scope) rfx.scope = safe(c.scope, ev);
    if (c.supply_from) rfx.supply_from = c.supply_from; if (c.supply_to) rfx.supply_to = c.supply_to; if (c.reply_by) rfx.reply_by = c.reply_by;
    if (c.questions) { const used: string[] = []; rfx.questions = c.questions.map((q) => { const old = rfx.questions.find((x) => x.text === q.text && !used.includes(x.id)); const qid = old?.id ?? nextId("Q", [...used, ...rfx.questions.map((x) => x.id)]); used.push(qid); return { id: qid, ...q }; }); }
    if (c.terms) rfx.terms = c.terms.filter((t) => !leaks(t.text, ev));
    if (JSON.stringify([rfx.items, rfx.questions]) !== before) rfx.version++;
    ev.chat.push({ who: "ai", text: c.reply, options: c.options, at: now() });
    ev.chat_busy = null;
  });
}

/** Buyer says something (or attaches files) while writing the RFx. Returns at once; the reply lands in the event. */
export function say(id: string, text: string, files: string[] = []) {
  change(id, (ev) => { ev.chat.push({ who: "buyer", text, files, at: now() }); ev.chat_busy = { since: Date.now(), what: files.length ? "Reading your files" : "Working on your RFx" }; ev.chat_error = null; });
  void (async () => {
    try {
      const ev = load(id)!;
      await Promise.all(ev.library.filter((f) => files.includes(f.label)).map((f) => ai.digest(id, f.name)));
      await applyCopilot(id, await ai.copilot(load(id)!));
    } catch (e) { change(id, (ev) => { ev.chat_busy = null; ev.chat_error = msg(e); }); }
  })();
}

/** Read (or re-read) everything a vendor has sent so far. */
export function readVendor(id: string, vendorId: string) {
  const start = Date.now();
  change(id, (ev) => { const r = ev.replies[vendorId]; r.busy = { since: start, what: "Reading" }; r.error = null; });
  void (async () => {
    try {
      const ev = load(id)!, v = ev.vendors.find((x) => x.id === vendorId)!;
      const [prices, quality] = await Promise.all([ai.readPrices(ev, v), ai.readQuality(ev, v)]);
      change(id, (e) => {
        const r = e.replies[vendorId];
        if (r.busy?.since !== start) return; // a newer message arrived and is being read
        r.read = { prices, quality, at: now(), seconds: Math.round((Date.now() - start) / 1000), rfx_version: ev.rfx.version }; r.busy = null; r.follow_up = null; e.award = null;
        // Settled points belonged to the old quote.
        for (const k of Object.keys(e.decisions)) if (k.split(":")[1] === vendorId) delete e.decisions[k];
      });
    } catch (e) { change(id, (ev) => { const r = ev.replies[vendorId]; if (r.busy?.since === start) { r.busy = null; r.error = msg(e); } }); }
  })();
}
export function vendorSent(id: string, vendorId: string, text: string, files: { name: string; data: Buffer }[]) {
  const saved = files.map((f) => putFile(id, f.name, f.data));
  if (text.trim()) saved.push(putFile(id, "message.txt", text.trim()));
  if (!saved.length) throw new Error("Nothing was sent");
  change(id, (ev) => { ev.replies[vendorId] ??= blankReply(); ev.replies[vendorId].files.push(...saved); });
  readVendor(id, vendorId);
}
export async function draftFollowUp(id: string, vendorId: string) {
  const ev = load(id)!, c = compare(ev), v = ev.vendors.find((x) => x.id === vendorId)!;
  const names = new Map(ev.rfx.items.map((i) => [i.id, i.name]));
  const points = [
    ...c.checks.filter((k) => k.vendor_id === vendorId && k.kind === "number").map((k) => k.title),
    ...c.cells.filter((l) => l.vendor_id === vendorId).flatMap((l) => (!l.quoted ? [`${names.get(l.item_id)}: no price given`] : l.flags.filter((f) => !f.settled && !["far_from_last", "far_from_others", "charge_unknown", "no_rate"].includes(f.code)).map((f) => `${names.get(l.item_id)}: ${f.code === "same_as_before" ? "said same as before, please give the price" : f.text}`))),
    ...c.quality.filter((q) => q.vendor_id === vendorId && ["unsure", "no_answer"].includes(q.status)).map((q) => `${ev.rfx.questions.find((x) => x.id === q.question_id)!.text} (${q.reason})`),
  ];
  const text = points.length ? await ai.followUp(ev, v, points) : "Nothing to clear up. Their quote is complete.";
  change(id, (e) => { e.replies[vendorId].follow_up = text; });
}

/** Answer a question about the comparison: the AI plans, the engine recalculates, SQL fetches, the AI writes. */
export function askAbout(id: string, question: string) {
  const start = Date.now();
  const step = (what: string) => change(id, (ev) => { ev.ask_busy = { since: start, what, question }; ev.ask_error = null; });
  step("Looking through the quotes");
  void (async () => {
    try {
      const ev = load(id)!;
      let plan: SqlPlan = await ai.planSql(ev, question), table: Table;
      try { table = await runSql(ev, plan.sql, plan.what_if); }
      catch (e) { step("Trying another way"); plan = await ai.planSql(ev, question, { sql: plan.sql, error: msg(e) }); table = await runSql(ev, plan.sql, plan.what_if); }
      step("Writing the answer");
      const written = await ai.writeAnswer(ev, question, plan, table).catch(() => null);
      change(id, (e) => { e.answers.push({ id: newId(4), question, plan, ...table, written, decisions: Object.keys(ev.decisions).length, seconds: Math.round((Date.now() - start) / 1000) }); e.ask_busy = null; });
    } catch (e) { change(id, (ev) => { ev.ask_busy = null; ev.ask_error = msg(e); }); }
  })();
}

export function decide(id: string, key: string, action: "accept" | "reject" | "set" | "undo", value?: number) {
  if (action === "set" && !(typeof value === "number" && Number.isFinite(value) && value >= 0)) throw new Error("Please give a number");
  change(id, (ev) => {
    if (key.startsWith("fx:")) { if (value) ev.rules.fx[key.slice(3)] = value; }
    else if (action === "undo") delete ev.decisions[key];
    else ev.decisions[key] = { action, value, at: now() };
    ev.award = null;
  });
}
export function setRule(id: string, rule: string, value: number | null) {
  if (value != null && !(Number.isFinite(value) && value >= 0)) throw new Error("Please give a number");
  change(id, (ev) => {
    if (rule === "max_share_pct") ev.rules.max_share_pct = value && value < 100 ? value : null;
    else if (rule === "min_score") ev.rules.min_score = value || null;
    else if (rule === "price_gap_pct") ev.rules.price_gap_pct = value || 15;
    else if (/^fx:[A-Z]{3}$/.test(rule) && value) ev.rules.fx[rule.slice(3)] = value;
    ev.award = null;
  });
}
export function award(id: string) {
  const c = compare(load(id)!);
  if (!c.recommended) throw new Error("There is nothing to award yet");
  if (c.checks.length) throw new Error(`Settle ${c.checks.length} open point${c.checks.length > 1 ? "s" : ""} first`);
  change(id, (ev) => { ev.award = { at: now(), total: c.recommended!.net }; });
}

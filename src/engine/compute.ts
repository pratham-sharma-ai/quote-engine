// Pure arithmetic. No AI here: the same inputs always give the same comparison and award.
import type { WhatIf } from "./schemas";
import type { Item, Rfx, RfxEvent, Rules, Vendor } from "./types";

export type FlagCode = "unsure_reading" | "same_as_before" | "far_from_others" | "far_from_last" | "charge_unknown" | "wrong_spec" | "no_rate" | "no_weight" | "odd_unit";
export interface Flag { code: FlagCode; text: string; settled: boolean }
export interface Cell {
  item_id: string; vendor_id: string; quoted: boolean; as_quoted: string;
  price: number | null; // per item unit, buyer's currency, every known charge included
  base: number | null; extras: number; spend: number | null;
  flags: Flag[]; steps: string[]; usable: boolean; per_kg: boolean; currency: string;
}
export interface VendorSummary { vendor_id: string; read: boolean; quoted: number; score: number | null; failed: string | null; low: boolean; total: number | null; filled: number }
export interface Pick { item_id: string; vendor_id: string; price: number; spend: number }
export interface Scenario { key: "last_time" | "one_vendor" | "cheapest" | "recommended"; label: string; picks: Pick[]; gross: number; rebate: number; net: number; saving: number | null; saving_pct: number | null; shares: Record<string, number>; uncovered: number; note: string | null }
export interface Check { id: string; kind: "number" | "yes_no"; title: string; detail: string; hint?: string; vendor_id?: string; item_id?: string; file?: string; excerpt?: string; affects: number }
export interface QualityCell { question_id: string; vendor_id: string; status: "met" | "partly" | "not_met" | "unsure" | "no_answer"; answer: string; reason: string; excerpt: string; file: string }
export interface Comparison { cells: Cell[]; quality: QualityCell[]; vendors: VendorSummary[]; scenarios: Scenario[]; recommended: Scenario | null; checks: Check[]; last_total: number | null }

type Input = Pick2<RfxEvent, "rfx" | "vendors" | "rules" | "replies" | "decisions">;
type Pick2<T, K extends keyof T> = { [P in K]: T[P] };

const POINTS = { met: 1, partly: 0.5, unsure: 0.5, not_met: 0, no_answer: 0 } as const;
const r2 = (x: number) => Math.round(x * 100) / 100;
const median = (a: number[]) => { const b = [...a].sort((x, y) => x - y), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
export const fmt = (x: number, cur: string) => `${cur === "INR" ? "₹" : cur === "USD" ? "$" : cur + " "}${x.toLocaleString(cur === "INR" ? "en-IN" : "en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const isTax = (label: string) => /\b([ics]?gst|vat|tax|taxes|duty)\b/i.test(label);
function toBase(amount: number, cur: string, rules: Rules): number | null {
  if (cur === rules.currency) return amount;
  const r = rules.fx[cur];
  return r ? amount * r : null;
}

function applyWhatIf(ev: Input, w?: WhatIf | null): Input {
  if (!w) return ev;
  const rfx: Rfx = { ...ev.rfx, items: ev.rfx.items.map((i) => { const c = w.qty_changes.find((q) => !q.item_ids.length || q.item_ids.includes(i.id)); return c && i.qty != null ? { ...i, qty: i.qty * (1 + c.pct / 100) } : i; }) };
  return { ...ev, rfx, rules: { ...ev.rules, fx: { ...ev.rules.fx, ...Object.fromEntries(w.fx.map((f) => [f.currency, f.rate])) }, max_share_pct: w.no_share_limit ? null : w.max_share_pct ?? ev.rules.max_share_pct } };
}

export function compare(event: Input, what_if?: WhatIf | null): Comparison {
  const ev = applyWhatIf(event, what_if);
  const { rfx, rules, decisions } = ev;
  const cur = rules.currency;
  const vendors = ev.vendors.filter((v) => ev.replies[v.id]?.read);
  const itemById = new Map(rfx.items.map((i) => [i.id, i]));
  const cells: Cell[] = [];

  for (const v of vendors) {
    const read = ev.replies[v.id].read!.prices;
    const mine: { cell: Cell; item: Item }[] = [];
    for (const item of rfx.items) {
      const l = read.lines.find((x) => x.item_id === item.id);
      const cell: Cell = { item_id: item.id, vendor_id: v.id, quoted: !!l && l.state !== "not_quoted", as_quoted: "Not quoted", price: null, base: null, extras: 0, spend: null, flags: [], steps: [], usable: false, per_kg: l?.per_unit === "kg", currency: l?.currency ?? cur };
      cells.push(cell);
      if (!l || l.state === "not_quoted") continue;
      const id = `${v.id}:${item.id}`, d = decisions[`line:${id}`], ok = d?.action === "accept" || d?.action === "set";
      const flag = (code: FlagCode, text: string, settled = ok) => cell.flags.push({ code, text, settled });
      if (l.state === "same_as_before" && l.price == null) {
        cell.as_quoted = "Same as before"; cell.currency = cur;
        cell.base = item.last_price;
        flag("same_as_before", item.last_price == null ? "They said “same as before”, but we have no earlier price." : `They said “same as before”. We used what we paid last time, ${fmt(item.last_price, cur)}.`);
        cell.steps.push("Same as before", item.last_price == null ? "No earlier price on file" : `Last price ${fmt(item.last_price, cur)}`);
      } else if (l.price != null) {
        cell.as_quoted = `${fmt(l.price, l.currency)} ${l.per_unit === "item_unit" ? (l.per_qty === 1 ? `a ${item.unit}` : `per ${l.per_qty}`) : l.unit_as_written}`;
        cell.steps.push(`Quoted ${cell.as_quoted}`);
        let x = l.price / (l.per_qty || 1);
        if (l.per_qty !== 1) cell.steps.push(`÷ ${l.per_qty} = ${fmt(x, l.currency)}`);
        let good = true;
        if (l.per_unit === "kg" && item.unit.toLowerCase() !== "kg") {
          if (item.unit_weight_kg) { x *= item.unit_weight_kg; cell.steps.push(`× ${item.unit_weight_kg} kg a ${item.unit} = ${fmt(x, l.currency)}`); }
          else { good = false; flag("no_weight", `Quoted per kg, but we do not know what one ${item.unit} weighs.`, false); }
        } else if (l.per_unit === "other") { good = false; flag("odd_unit", `Quoted ${l.unit_as_written}. We cannot turn that into a price per ${item.unit}.`, false); }
        if (l.currency !== cur) {
          const y = toBase(x, l.currency, rules);
          if (y == null) { good = false; flag("no_rate", `Quoted in ${l.currency}. We need your exchange rate.`, false); }
          else { cell.steps.push(`× ${rules.fx[l.currency]} = ${fmt(y, cur)}`); x = y; }
        }
        if (good) cell.base = x;
        for (const p of what_if?.price_changes ?? []) if (cell.base != null && (!p.vendor_id || p.vendor_id === v.id) && (!p.item_ids.length || p.item_ids.includes(item.id)) && (!p.only_quoted_per_kg || cell.per_kg) && (!p.only_currency || p.only_currency === l.currency)) { cell.base *= 1 + p.pct / 100; cell.steps.push(`${p.pct > 0 ? "+" : ""}${p.pct}% (what if)`); }
        const others = l.other_readings.filter((o) => o !== l.price && Math.abs(o * l.per_qty - l.price!) > 0.01);
        if (l.confidence < 0.85) flag("unsure_reading", `Not a clear reading. We read ${fmt(l.price, l.currency)}${others.length ? `; it could be ${others.map((o) => fmt(o, l.currency)).join(" or ")}` : ""}.`);
      }
      if (l.spec_ok === "no") flag("wrong_spec", `Not what we asked for: ${l.spec_note}.`, decisions[`spec:${id}`]?.action === "accept");
      mine.push({ cell, item });
    }
    // Extra charges, spread onto each item so every price means the same thing.
    const baseTotal = mine.reduce((a, m) => a + (m.cell.base ?? 0) * (m.item.qty ?? 0), 0);
    read.charges.forEach((c, i) => {
      if (isTax(c.label)) return; // tax is the same for everyone and is claimed back, so it never enters the comparison
      const amount = decisions[`charge:${v.id}:${i}`]?.value ?? c.amount;
      const inBase = amount == null ? null : c.kind === "percent" ? amount : toBase(amount, c.currency, rules);
      for (const { cell, item } of mine) {
        if (c.item_ids.length && !c.item_ids.includes(item.id)) continue;
        if (c.only_group && c.only_group !== item.group) continue;
        if (inBase == null) { cell.flags.push({ code: "charge_unknown", text: `${c.label} is extra, but they gave no amount.`, settled: false }); continue; }
        if (cell.base == null) continue;
        if (c.kind === "per_kg" && !item.unit_weight_kg) { cell.flags.push({ code: "no_weight", text: `${c.label} is per kg, but we do not know the weight.`, settled: false }); continue; }
        const add = c.kind === "per_item_unit" ? inBase : c.kind === "per_kg" ? (item.unit_weight_kg ?? 0) * inBase : c.kind === "once_per_item" ? (item.qty ? inBase / item.qty : 0) : c.kind === "percent" ? (cell.base * inBase) / 100 : baseTotal ? (cell.base * inBase) / baseTotal : 0;
        cell.extras += add;
        if (add) cell.steps.push(`+ ${c.label} ${fmt(add, cur)}`);
      }
    });
    for (const { cell, item } of mine) {
      const d = decisions[`line:${v.id}:${item.id}`];
      if (d?.action === "set" && d.value != null) { cell.price = r2(d.value); cell.steps.push(`You set ${fmt(d.value, cur)}`); }
      else if (cell.base != null) { cell.price = r2(cell.base + cell.extras); cell.steps.push(`= ${fmt(cell.price, cur)} a ${item.unit}`); }
      cell.spend = cell.price != null && item.qty != null ? r2(cell.price * item.qty) : null;
      cell.usable = cell.spend != null && d?.action !== "reject" && !cell.flags.some((f) => f.code === "wrong_spec" && !f.settled);
    }
  }
  // Prices far from the others, or from what we paid.
  for (const c of cells) {
    if (c.price == null) continue;
    const ok = ["accept", "set"].includes(decisions[`line:${c.vendor_id}:${c.item_id}`]?.action ?? "");
    const peers = cells.filter((p) => p.item_id === c.item_id && p.vendor_id !== c.vendor_id && p.price != null).map((p) => p.price!);
    if (peers.length >= 2) { const m = median(peers), g = ((c.price - m) / m) * 100; if (Math.abs(g) > rules.price_gap_pct) c.flags.push({ code: "far_from_others", text: `${Math.abs(g).toFixed(0)}% ${g < 0 ? "below" : "above"} the other vendors.`, settled: ok }); }
    const last = itemById.get(c.item_id)!.last_price;
    if (last) { const g = ((c.price - last) / last) * 100; if (Math.abs(g) > rules.price_gap_pct) c.flags.push({ code: "far_from_last", text: `${Math.abs(g).toFixed(0)}% ${g < 0 ? "below" : "above"} what we paid last time.`, settled: ok }); }
  }

  // Questionnaire: the AI gives a status with evidence, these rules give the points.
  const quality: QualityCell[] = [], summaries: VendorSummary[] = [];
  const max = rfx.questions.reduce((a, q) => a + q.points, 0);
  for (const v of vendors) {
    const read = ev.replies[v.id].read!.quality;
    let pts = 0, possible = 0, failed: string | null = null;
    for (const q of rfx.questions) {
      const a = read.answers.find((x) => x.question_id === q.id);
      const d = decisions[`quality:${v.id}:${q.id}`];
      let status = a?.status ?? "no_answer", reason = a?.reason ?? "They did not answer this.";
      const doc = a && read.documents.find((x) => x.file === a.file && x.valid_until);
      if (status === "met" && doc && rfx.supply_to && doc.valid_until! < rfx.supply_to) { status = "unsure"; reason = `The document ends ${doc.valid_until}, before the supply period ends (${rfx.supply_to}).`; }
      if (d) { status = d.action === "accept" ? "met" : "not_met"; reason = d.action === "accept" ? "You accepted this." : "You rejected this."; }
      quality.push({ question_id: q.id, vendor_id: v.id, status, reason, answer: a?.answer ?? "No answer", excerpt: a?.excerpt ?? "", file: a?.file ?? "" });
      pts += q.points * POINTS[status];
      possible += q.points * (status === "unsure" || status === "no_answer" ? 1 : POINTS[status]);
      if (q.must_pass && status === "not_met") failed ??= `Failed: ${q.text}`;
    }
    const score = max ? Math.round((pts / max) * 100) : null;
    // A vendor is out on score only if open answers could not lift it over the limit. Otherwise the buyer decides.
    let low = false;
    if (!failed && score != null && rules.min_score != null && score < rules.min_score) {
      const d = decisions[`score:${v.id}`]?.action, best = Math.round((possible / max) * 100);
      if (d === "reject" || (best < rules.min_score && d !== "accept")) failed = `Scored ${score}, below your ${rules.min_score}`;
      else if (d !== "accept") low = true;
    }
    summaries.push({ vendor_id: v.id, read: true, quoted: cells.filter((c) => c.vendor_id === v.id && c.quoted).length, score, failed, low, total: null, filled: 0 });
  }
  for (const s of summaries) {
    let total = 0, filled = 0, priced = 0;
    for (const i of rfx.items) {
      const own = cells.find((c) => c.vendor_id === s.vendor_id && c.item_id === i.id)!;
      if (own.usable) { total += own.spend!; priced++; continue; }
      const others = cells.filter((c) => c.item_id === i.id && c.vendor_id !== s.vendor_id && c.usable).map((c) => c.spend!);
      if (others.length) { total += Math.max(...others); filled++; } else if (i.last_price != null && i.qty != null) { total += i.last_price * i.qty; filled++; }
    }
    s.total = priced ? r2(total) : null; s.filled = filled;
  }

  // Award options.
  const drop = new Set(what_if?.drop_vendor_ids ?? []);
  const allowed = new Set(summaries.filter((s) => !drop.has(s.vendor_id) && (!s.failed || what_if?.allow_failed_vendors)).map((s) => s.vendor_id));
  const open = cells.filter((c) => c.usable && allowed.has(c.vendor_id));
  const lastKnown = rfx.items.length > 0 && rfx.items.every((i) => i.last_price != null && i.qty != null);
  const last_total = lastKnown ? r2(rfx.items.reduce((a, i) => a + i.last_price! * i.qty!, 0)) : null;
  const name = (id: string) => ev.vendors.find((v: Vendor) => v.id === id)?.name ?? id;
  const finish = (key: Scenario["key"], label: string, chosen: Cell[], note: string | null = null): Scenario => {
    const by: Record<string, number> = {}; let gross = 0, rebate = 0;
    for (const c of chosen) { by[c.vendor_id] = (by[c.vendor_id] ?? 0) + c.spend!; gross += c.spend!; }
    for (const [id, sp] of Object.entries(by)) { const r = ev.replies[id]?.read?.prices.rebate; if (r && sp >= r.min_spend) rebate += (sp * r.pct) / 100; }
    const net = gross - rebate, uncovered = rfx.items.length - chosen.length;
    // A saving is only honest when the same items are on both sides.
    const lastSame = chosen.every((c) => itemById.get(c.item_id)!.last_price != null) ? chosen.reduce((a, c) => a + itemById.get(c.item_id)!.last_price! * itemById.get(c.item_id)!.qty!, 0) : null;
    return { key, label, picks: chosen.map((c) => ({ item_id: c.item_id, vendor_id: c.vendor_id, price: c.price!, spend: c.spend! })), gross: r2(gross), rebate: r2(rebate), net: r2(net), saving: lastSame && chosen.length ? r2(lastSame - net) : null, saving_pct: lastSame && chosen.length ? r2(((lastSame - net) / lastSame) * 100) : null, shares: Object.fromEntries(Object.entries(by).map(([k, x]) => [k, gross ? x / gross : 0])), uncovered, note };
  };
  const scenarios: Scenario[] = [];
  const singles = [...allowed].map((id) => open.filter((c) => c.vendor_id === id)).filter((l) => l.length === rfx.items.length && l.length).map((l) => finish("one_vendor", `Everything from ${name(l[0].vendor_id)}`, l)).sort((a, b) => a.net - b.net);
  if (singles[0]) scenarios.push(singles[0]);
  const best = new Map<string, Cell>();
  for (const c of open) { const b = best.get(c.item_id); if (!b || c.price! < b.price!) best.set(c.item_id, c); }
  let recommended: Scenario | null = null;
  if (best.size) {
    const cheapest = finish("cheapest", "Cheapest vendor for each item", [...best.values()]);
    scenarios.push(cheapest);
    let note: string | null = null;
    const cap = rules.max_share_pct == null ? null : rules.max_share_pct / 100;
    if (cap != null) for (let guard = 0; guard < 2000; guard++) {
      const by: Record<string, number> = {}; let tot = 0;
      for (const c of best.values()) { by[c.vendor_id] = (by[c.vendor_id] ?? 0) + c.spend!; tot += c.spend!; }
      const over = Object.keys(by).find((k) => by[k] / tot > cap + 1e-9);
      if (!over) break;
      let move: { to: Cell; cost: number } | null = null;
      for (const c of best.values()) if (c.vendor_id === over) for (const o of open) if (o.item_id === c.item_id && o.vendor_id !== over && ((by[o.vendor_id] ?? 0) + o.spend!) / tot <= cap) { const cost = (o.spend! - c.spend!) / c.spend!; if (!move || cost < move.cost) move = { to: o, cost }; }
      if (!move) { note = `Your ${rules.max_share_pct}% limit cannot be met: nobody else can take more from ${name(over).replace(/\.$/, "")}.`; break; }
      best.set(move.to.item_id, move.to);
    }
    recommended = finish("recommended", cap == null ? "Our pick" : `Our pick: cheapest within your ${rules.max_share_pct}% limit`, rfx.items.flatMap((i) => best.get(i.id) ?? []), note);
    // One vendor can beat a split once its volume rebate is counted.
    if (singles[0] && singles[0].net < recommended.net && cap == null) recommended = { ...singles[0], key: "recommended" };
    scenarios.push(recommended);
  }

  // What the buyer must settle before awarding.
  const checks: Check[] = [];
  const picked = new Set(recommended?.picks.map((p) => `${p.vendor_id}:${p.item_id}`));
  for (const c of new Set(cells.filter((x) => x.flags.some((f) => f.code === "no_rate")).map((x) => x.currency))) checks.push({ id: `fx:${c}`, kind: "number", title: `What is your rate for 1 ${c} in ${cur}?`, detail: `Some prices are in ${c}. We will not guess the rate.`, affects: cells.filter((x) => x.currency === c && x.quoted).length });
  for (const v of vendors.filter((x) => allowed.has(x.id))) {
    ev.replies[v.id].read!.prices.charges.forEach((c, i) => {
      if (isTax(c.label) || c.amount != null || decisions[`charge:${v.id}:${i}`]) return;
      const how = { per_item_unit: `per ${rfx.items[0]?.unit ?? "unit"}`, per_kg: "per kg", once_per_item: "once per item", once_total: "once in total", percent: "as a percent" }[c.kind];
      checks.push({ id: `charge:${v.id}:${i}`, kind: "number", title: `How much is ${v.name}'s ${c.label.toLowerCase()}, ${how}?`, detail: "They say it is extra but give no amount. Until you fill this in, their prices look lower than they are.", hint: rules.notes.find((x) => c.label.toLowerCase().split(" ").some((w) => w.length > 3 && x.toLowerCase().includes(w))), vendor_id: v.id, file: c.file, excerpt: c.excerpt, affects: cells.filter((x) => x.vendor_id === v.id && x.quoted).length });
    });
    const sum = summaries.find((s) => s.vendor_id === v.id)!;
    if (recommended?.shares[v.id] && sum.low) { const open = quality.filter((x) => x.vendor_id === v.id && ["unsure", "no_answer"].includes(x.status)).length; checks.push({ id: `score:${v.id}`, kind: "yes_no", title: `Keep ${v.name} with a quality score of ${sum.score}?`, detail: `Your lowest allowed is ${rules.min_score}. ${open} of their answers ${open === 1 ? "is" : "are"} still open and could lift the score.`, vendor_id: v.id, affects: recommended.picks.filter((p) => p.vendor_id === v.id).length }); }
    if (recommended?.shares[v.id]) for (const q of quality.filter((x) => x.vendor_id === v.id && ["unsure", "no_answer"].includes(x.status))) {
      const question = rfx.questions.find((x) => x.id === q.question_id)!;
      if (question.must_pass) checks.push({ id: `quality:${v.id}:${q.question_id}`, kind: "yes_no", title: question.text, detail: `${v.name}: ${q.reason}`, vendor_id: v.id, file: q.file, excerpt: q.excerpt, affects: recommended.picks.filter((p) => p.vendor_id === v.id).length });
    }
  }
  for (const c of cells) {
    const bad = c.flags.filter((f) => !f.settled && !["charge_unknown", "no_rate"].includes(f.code));
    if (!bad.length || !picked.has(`${c.vendor_id}:${c.item_id}`)) continue;
    const l = ev.replies[c.vendor_id].read!.prices.lines.find((x) => x.item_id === c.item_id)!;
    checks.push({ id: `line:${c.vendor_id}:${c.item_id}`, kind: "yes_no", title: `${itemById.get(c.item_id)!.name}: ${fmt(c.price!, cur)}`, detail: `${name(c.vendor_id)}. ${bad.map((f) => f.text).join(" ")}`, vendor_id: c.vendor_id, item_id: c.item_id, file: l.file, excerpt: l.excerpt, affects: 1 });
  }
  return { cells, quality, vendors: summaries, scenarios, recommended, checks, last_total };
}

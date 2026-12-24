// Server only. No AI in this file. The same rows, answers and settings always give the same result.
import path from "node:path";
import { createHash } from "node:crypto";
import { readAll, select, ANSWER_TABLES } from "./db";
import { toInr } from "./price";
import type { Cell, Offer, Plan, Question, Row, Settings, State, VendorCost } from "./types";

type Data = Record<string, Row[]>;
const num = (x: Cell | undefined) => (x == null ? null : Number(x));
const rupee = (x: number) => `₹${x.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const median = (x: number[]) => { const s = [...x].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

export interface Verdict { vendor: string; item_code: string | null; rule_no: number; result: "pass" | "fail" | "not_stated"; must: boolean; rule: string; said: string | null; source: string | null }
/** Runs the locked SQL checks on every vendor. */
export async function runChecks(st: State, db: Data): Promise<Verdict[]> {
  const rows: [string, Row][] = [], back = new Map<string, Row | undefined>(), done = st.quotes.filter((d) => d.state === "done").map((d) => d.id);
  for (const r of db.rfx_rules) if (r.about !== "none") for (const v of done) for (const c of r.about === "item" ? db.quotes.filter((x) => x.vendor === v && x.status === "priced" && x.item_code != null).map((x) => x.item_code) : [null]) {
    const mine = db.answers.filter((a) => a.vendor === v && a.rule_no === r.rule_no), a = mine.find((x) => x.item_code === c) ?? mine.find((x) => x.item_code == null), k = `${v}|${r.rule_no}|${c}`;
    if (back.has(k)) continue; back.set(k, a);
    rows.push(["temp.answers", { vendor: v, rule_no: r.rule_no, item_code: c, number: a?.number ?? null, yes: a?.yes ?? null, said: null, source: null }]);
  }
  const out: Verdict[] = [], ddl = ANSWER_TABLES.replace("CREATE TABLE", "CREATE TEMP TABLE");
  for (const c of st.checks) {
    if (!c.sql || c.failed || c.unclear) continue;
    const r = db.rfx_rules.find((x) => x.rule_no === c.rule_no)!, got = await select(c.sql, { ddl, rows }), at = (n: string) => got.columns.findIndex((x) => x.toLowerCase() === n);
    for (const x of got.rows) { const vendor = String(x[at("vendor")]), item = x[at("item_code")] as string | null, a = back.get(`${vendor}|${c.rule_no}|${item}`); out.push({ vendor, item_code: item, rule_no: c.rule_no, result: x[at("result")] as Verdict["result"], must: r.strength === "must", rule: String(r.rule), said: (a?.said ?? null) as string | null, source: (a?.source ?? null) as string | null }); }
  }
  return out;
}

/** Turns the rows into: what each vendor may win, and what only a person can decide. */
export async function evaluate(st: State) {
  const db = await readAll(), S = st.settings, A = st.answers, checks = await runChecks(st, db), questions: Question[] = [], offers: Offer[] = [];
  const vendors = st.quotes.filter((d) => d.state === "done"), nameOf = (v: string) => vendors.find((d) => d.id === v)?.label ?? v;
  const items = db.rfx_items, itemName = (c: Cell) => String(items.find((i) => i.item_code === c)?.name ?? c);
  const add = (x: Omit<Question, "answer">) => { questions.push({ ...x, answer: A[x.key] }); return A[x.key]; };
  const HOLD = { value: "hold", label: "Keep on hold" };

  // Your RFx: what a rule means, and points the AIs could not settle
  for (const c of st.checks) {
    const r = db.rfx_rules.find((x) => x.rule_no === c.rule_no); if (!r) continue;
    if (c.unclear) add({ key: `rule:${c.rule_no}`, about: "Your RFx", title: c.unclear, why: `You wrote: “${r.rule}” Nothing is checked against it until you decide.`, options: [...(c.meanings ?? []).map((m) => ({ value: m, label: m })), { value: "skip", label: "Do not check it" }], input: "text", money: 1e15, holds: false });
    else if (A[`rule:${c.rule_no}`]) add({ key: `rule:${c.rule_no}`, about: "Your RFx", title: "What do you mean by this rule?", why: `You wrote: “${r.rule}”`, options: [{ value: A[`rule:${c.rule_no}`], label: A[`rule:${c.rule_no}`] }], input: "text", money: 1e15, holds: false });
    if (c.failed && A[`rule:${c.rule_no}`] !== "skip") add({ key: `rule:${c.rule_no}`, about: "Your RFx", title: "How exactly should we check this rule?", why: `You wrote: “${r.rule}” ${c.failed}`, options: [{ value: "skip", label: "Do not check it" }], input: "text", money: 1e15, holds: false });
  }
  const held = new Map<string, string[]>(), hold = (v: string, c: string | null, why: string) => { const k = `${v}|${c ?? "*"}`; held.set(k, [...(held.get(k) ?? []), why]); };
  const worth = (v: string | null, c: string | null) => db.quotes.filter((r) => (!v || r.vendor === v) && (!c || r.item_code === c)).reduce((a, r) => a + (num(r.price_inr) ?? num(items.find((i) => i.item_code === r.item_code)?.last_price) ?? 0) * (num(items.find((i) => i.item_code === r.item_code)?.qty) ?? 0), 0);
  for (const d of [st.rfx, ...vendors]) for (const o of d?.open ?? []) {
    const a = add({ key: o.key, about: o.vendor ? nameOf(o.vendor) : "Your RFx", title: o.title, why: o.why, source: o.source, file: d!.file, picture: o.picture, options: [...o.options.map(({ value, label }) => ({ value, label })), ...(o.vendor ? [HOLD] : [])], input: o.input ? "number" : undefined, money: worth(o.vendor ?? null, o.item_code ?? null), holds: true });
    if (a == null || a === "hold") for (const v of o.vendor ? [o.vendor] : vendors.map((x) => x.id)) hold(v, o.item_code ?? (o.vendor ? null : "-"), o.title);
  }
  const lotTotal = (r: Row) => toInr({ ...r, per_qty: 1, in_one: 1 }, db.fx_rates);
  for (const d of vendors) {
    const v = d.id, mine = db.quotes.filter((r) => r.vendor === v && r.item_code != null), src = (r: Row) => String(r.source ?? "");
    // Rules they did not answer. One question for each rule, not one for each item.
    for (const r of db.rfx_rules.filter((x) => x.strength === "must")) {
      const not = checks.filter((x) => x.vendor === v && x.rule_no === r.rule_no && x.result === "not_stated" && (x.item_code == null || mine.some((y) => y.item_code === x.item_code && (y.price_inr != null || y.lot))) && !d.open.some((o) => o.key === `rule:${v}:${r.rule_no}:${x.item_code ?? ""}` && (A[o.key] ?? "hold") === "hold")); if (!not.length) continue;
      const vendorWide = not[0].item_code == null, soft = !!A[`rule:${r.rule_no}`], a = add({ key: `said:${v}:${r.rule_no}`, about: d.label, title: vendorWide ? `They do not say: ${String(r.ask).replace(/^./, (x) => x.toLowerCase())}` : `They do not confirm the spec or rule for ${not.length} item${not.length > 1 ? "s" : ""}`, why: `Your rule: “${r.rule}”${soft ? " It was unclear in your RFx, so it does not block them unless you say so." : ""}`, source: vendorWide ? undefined : not.map((x) => itemName(x.item_code)).join(", "), file: d.file, options: [HOLD, { value: "ok", label: "They confirmed it, accept" }, { value: "out", label: "Rule them out" }], money: vendorWide ? worth(v, null) : not.reduce((s, x) => s + worth(v, x.item_code), 0), holds: !soft });
      if ((a == null && !soft) || a === "hold") for (const x of not) hold(v, x.item_code, `Not stated: ${r.ask}`);
      if (a === "out") for (const x of not) hold(v, x.item_code, "!You ruled this out");
    }
    for (const c of db.charges.filter((x) => x.vendor === v && x.amount == null)) {
      const a = add({ key: `charge:${v}:${c.label}:${c.item_code ?? ""}`, about: d.label, title: `How much is “${c.label}”${c.item_code ? ` for ${itemName(c.item_code)}` : ""}?`, why: `They add it, but give no amount. Type it in${c.kind === "percent" ? "" : " ₹"}${c.kind === "once_per_order" ? " for the whole order" : c.kind === "once_per_item" ? " per item" : c.kind === "percent" ? " percent of the price" : " for each unit"}.`, source: src(c), file: d.file, options: [HOLD, { value: "0", label: "It is included, ₹0" }], input: "number", money: worth(v, c.item_code as string | null), holds: true });
      if (a == null || a === "hold") hold(v, c.item_code as string | null, `${c.label}: amount not given`);
    }
    for (const c of [...db.charges, ...db.discounts].filter((x) => x.vendor === v && x.currency && x.currency !== "INR" && !db.fx_rates.some((f) => f.currency === x.currency))) hold(v, null, `No exchange rate for ${c.currency}`);
    for (const x of db.discounts.filter((y) => y.vendor === v && y.other_condition)) add({ key: `disc:${v}:${x.label}:${x.item_code ?? ""}`, about: d.label, title: `Will you meet this: ${x.other_condition}?`, why: `Then they take off ${x.percent != null ? `${x.percent}%` : rupee(Number(x.amount))}. Until you say yes, it is not counted.`, source: src(x), file: d.file, options: [{ value: "no", label: "No, do not count it" }, { value: "yes", label: "Yes, count it" }], money: worth(v, null) * Number(x.percent ?? 0) / 100, holds: false });
    for (const r of mine) {
      const it = items.find((i) => i.item_code === r.item_code)!, c = String(r.item_code), qty = num(it.qty) ?? 0, key = `${v}:${c}`, p = num(r.price_inr); if (r.status !== "priced") continue;
      if (p == null && !(r.lot && r.price != null && lotTotal(r) != null) && !d.open.some((o) => o.item_code === c)) {
        const a = add({ key: `noprice:${key}`, about: d.label, title: `What is the price of ${it.name} per ${it.unit}, in ₹?`, why: r.price == null ? "They give no number." : r.in_one == null ? `They price per ${r.per_unit}, but do not say how much one ${it.unit} is.` : `There is no exchange rate for ${r.currency}.`, source: src(r), file: d.file, options: [HOLD], input: "number", money: worth(v, c), holds: true });
        if (a == null || a === "hold") hold(v, c, "No usable price");
      }
      if (p != null && !d.open.some((o) => o.item_code === c && /^(price|alt):/.test(o.key) && (A[o.key] ?? "hold") === "hold")) {
        const last = num(it.last_price), others = db.quotes.filter((x) => x.item_code === c && x.vendor !== v && x.price_inr != null && vendors.some((y) => y.id === x.vendor)).map((x) => Number(x.price_inr)), base = last ?? (others.length ? median(others) : null);
        if (base && Math.abs(p / base - 1) * 100 > S.price_alert) {
          const a = add({ key: `odd:${key}:${p}`, about: d.label, title: `${it.name}: is ${rupee(p)} right?`, why: `${Math.abs((p / base - 1) * 100).toFixed(0)}% ${p > base ? "above" : "below"} ${last != null ? `your last price, ${rupee(base)}` : `the middle of the other quotes, ${rupee(base)}`}.`, source: src(r), file: d.file, options: [HOLD, { value: "ok", label: "Yes, use it" }, { value: "out", label: "Leave it out" }], money: worth(v, c), holds: true });
          if (a == null || a === "hold") hold(v, c, `Price is more than ${S.price_alert}% off`); if (a === "out") hold(v, c, "!You left it out");
        }
      }
      if ((num(r.min_qty) ?? 0) > qty || (r.max_qty != null && num(r.max_qty)! < qty)) {
        const less = r.max_qty != null && num(r.max_qty)! < qty, a = add({ key: `qty:${key}`, about: d.label, title: less ? `They can supply only ${r.max_qty} of ${qty} ${it.name}. Use them for that part?` : `They want an order of at least ${r.min_qty} ${it.name}. You need ${qty}. Accept?`, why: less ? "The rest then goes to another vendor." : "The price is only valid on their terms.", source: src(r), file: d.file, options: [HOLD, { value: "ok", label: "Accept" }, { value: "out", label: "Leave it out" }], money: worth(v, c), holds: true });
        if (a == null || a === "hold") hold(v, c, "Quantity does not fit"); if (a === "out") hold(v, c, "!You left it out");
      }
    }
    for (const i of items) {
      const c = String(i.item_code), r = mine.find((x) => x.item_code === c), fail = checks.filter((x) => x.vendor === v && x.must && x.result === "fail" && (x.item_code == null || x.item_code === c)), h = [...(held.get(`${v}|*`) ?? []), ...(held.get(`${v}|${c}`) ?? [])];
      const typed = A[`noprice:${v}:${c}`], p = r ? num(r.price_inr) ?? (typed && typed !== "hold" ? Number(typed) : null) : null, gone = h.filter((x) => x.startsWith("!")).map((x) => x.slice(1));
      const cap = r?.max_qty != null && num(r.max_qty)! < Number(i.qty) ? { max: num(r.max_qty)! } : {}, lot = r?.lot && r.price != null && p == null ? { lot: String(r.lot), lot_total: lotTotal(r) ?? undefined } : {};
      offers.push({ vendor: v, item_code: c, price: p, ...cap, ...lot, ...(r?.min_qty != null ? { min: num(r.min_qty)! } : {}), ...(r?.status === "refused" ? { state: "refused" as const, why: ["They cannot supply it"] } : !r && !held.has(`${v}|${c}`) ? { state: "missing" as const, why: ["Not in their quote"] } : fail.length || gone.length ? { state: "out" as const, why: [...fail.map((x) => `Breaks your rule: “${x.rule}”${x.said ? ` They offer: ${x.said}.` : ""}`), ...gone] } : h.length ? { state: "hold" as const, why: h } : (p == null && !("lot_total" in lot)) || i.qty == null ? { state: "hold" as const, why: ["No usable price or quantity"] } : { state: "ok" as const, why: [] }) });
    }
  }
  // A lot is sold whole. Its total is spread over its items only to show a price for each; the sum is always the total.
  for (const v of vendors.map((d) => d.id)) for (const lot of new Set(offers.filter((o) => o.vendor === v && o.lot).map((o) => o.lot))) {
    const all = offers.filter((o) => o.vendor === v && o.lot === lot), row = (c: string) => items.find((i) => i.item_code === c)!, bad = all.find((o) => o.state === "out") ?? all.find((o) => o.state !== "ok");
    const size = (o: Offer) => { const i = row(o.item_code), other = offers.filter((x) => x.item_code === o.item_code && x.price != null && x.vendor !== v).map((x) => x.price!); return (num(i.last_price) ?? (other.length ? median(other) : 0)) * (num(i.qty) ?? 0); }, known = all.every((o) => size(o) > 0), sum = all.reduce((a, o) => a + (known ? size(o) : 1), 0);
    const share = new Map(all.map((o) => [o, (known ? size(o) : 1) / sum])); for (const o of all) o.price = (o.lot_total! * share.get(o)!) / (num(row(o.item_code).qty) || 1);
    if (bad) { for (const o of all) if (o.state === "ok") { o.state = bad.state; o.why = [`Sold only as a lot with ${itemName(bad.item_code)}`]; } continue; }
    const last = all.every((o) => row(o.item_code).last_price != null) ? all.reduce((a, o) => a + Number(row(o.item_code).last_price) * Number(row(o.item_code).qty), 0) : 0, off = last ? (all[0].lot_total! / last - 1) * 100 : 0;
    if (Math.abs(off) > S.price_alert) {
      const a = add({ key: `oddlot:${v}:${lot}:${all[0].lot_total}`, about: nameOf(v), title: `Is ${rupee(all[0].lot_total!)} right for ${all.map((o) => itemName(o.item_code)).join(", ")} together?`, why: `${Math.abs(off).toFixed(0)}% ${off > 0 ? "above" : "below"} what you paid last time, ${rupee(last)}.`, options: [HOLD, { value: "ok", label: "Yes, use it" }, { value: "out", label: "Leave it out" }], money: all[0].lot_total!, holds: true });
      if (a !== "ok") for (const o of all) { o.state = a === "out" ? "out" : "hold"; o.why = [a === "out" ? "You left it out" : `Lot price is more than ${S.price_alert}% off`]; }
    }
  }
  questions.sort((a, b) => b.money - a.money || a.key.localeCompare(b.key));
  return { db, checks, questions, offers, hash: createHash("sha256").update(JSON.stringify([db, offers, S, A])).digest("hex").slice(0, 12) };
}

// ------------------------------------------------ the exact optimiser
interface Terms { days: number | null; min_order: number; per: Row[]; once: number; perItem: Row[]; deals: { kind: "discount" | "free"; pct: number; amount: number; min: number; min_items: number; item: string | null; saves: (c: string) => number }[] }
/** max: they can supply only this many. lot: sold whole or not at all, with lotn items in it. */
export interface Bid { v: string; c: string; price: number; max?: number; min?: number; lot?: string; lotn?: number }
export interface Pick { v: string; c: string; price: number; qty: number; lot?: string }
export interface Problem { items: { code: string; qty: number }[]; offers: Bid[]; terms: Record<string, Terms>; required: number; s: Settings }
export const bid = (o: Offer, all: Offer[]): Bid => ({ v: o.vendor, c: o.item_code, price: o.price!, max: o.max, min: o.min, ...(o.lot ? { lot: `${o.vendor}|${o.lot}`, lotn: all.filter((x) => x.vendor === o.vendor && x.lot === o.lot).length } : {}) });
export function problem(st: State, ev: Awaited<ReturnType<typeof evaluate>>): Problem {
  const { db, offers } = ev, A = st.answers, fx = (r: Row) => (!r.currency || r.currency === "INR" ? 1 : Number(db.fx_rates.find((f) => f.currency === r.currency)?.inr ?? 1)), req = db.rfx_terms.find((t) => t.name === "payment_days");
  const terms: Problem["terms"] = {};
  for (const d of st.quotes.filter((x) => x.state === "done")) {
    const v = d.id, t = db.terms.find((x) => x.vendor === v), amount = (r: Row) => { const typed = A[`charge:${v}:${r.label}:${r.item_code ?? ""}`]; return r.amount == null ? Number(typed && typed !== "hold" ? typed : 0) : Number(r.amount) * (r.kind === "percent" ? 1 : fx(r)); };
    const ch = db.charges.filter((x) => x.vendor === v).map((r) => ({ ...r, amount: r.kind === "per_unit" && r.amount != null ? amount(r) * Number(r.in_one ?? 1) / Number(r.per_qty || 1) : amount(r) }) as Row);
    terms[v] = { days: num(t?.payment_days), min_order: num(t?.min_order_value) ?? 0, per: ch.filter((r) => r.kind === "per_unit" || r.kind === "percent"), perItem: ch.filter((r) => r.kind === "once_per_item"), once: 0, deals: [] };
    terms[v].once = ch.filter((r) => r.kind === "once_per_order" && r.free_above == null).reduce((a, r) => a + Number(r.amount), 0);
    for (const r of ch.filter((x) => x.kind === "once_per_order" && x.free_above != null)) { terms[v].once += Number(r.amount); terms[v].deals.push({ kind: "free", pct: 0, amount: Number(r.amount), min: Number(r.free_above), min_items: 0, item: null, saves: () => 0 }); }
    for (const r of db.discounts.filter((x) => x.vendor === v && (!x.other_condition || A[`disc:${v}:${x.label}:${x.item_code ?? ""}`] === "yes"))) terms[v].deals.push({ kind: "discount", pct: Number(r.percent ?? 0), amount: Number(r.amount ?? 0), min: Number(r.min_order_value ?? 0), min_items: Number(r.min_items ?? 0), item: r.item_code as string | null, saves: () => 0 });
  }
  return { items: db.rfx_items.filter((i) => i.qty != null).map((i) => ({ code: String(i.item_code), qty: Number(i.qty) })), offers: offers.filter((o) => o.state === "ok").map((o) => bid(o, offers)), terms, required: Number(String(req?.value ?? "").match(/\d+/)?.[0] ?? 0), s: st.settings };
}
/** Every way to buy one item: all from one vendor, or what one can supply plus the rest from another. */
export function ways(p: Problem, code: string): Pick[][] {
  const need = p.items.find((i) => i.code === code)!.qty, all = p.offers.filter((o) => o.c === code && (!o.lot || p.offers.filter((x) => x.lot === o.lot).length === o.lotn));
  const full = all.filter((o) => o.max == null || o.max >= need), part = all.filter((o) => o.max != null && o.max < need && o.max > 0 && !o.lot), of = (o: Bid, qty: number): Pick => ({ v: o.v, c: o.c, price: o.price, qty, lot: o.lot });
  const split = part.flatMap((a) => [...full.filter((b) => !b.lot && b.v !== a.v && need - a.max! >= (b.min ?? 0)).map((b) => [of(a, a.max!), of(b, need - a.max!)]), ...part.filter((b) => b.v > a.v && a.max! + b.max! >= need).map((b) => [of(a, a.max!), of(b, need - a.max!)])]);
  const out = [...full.map((o) => [of(o, need)]), ...split]; if (out.length) return out;
  const most = Math.max(0, ...part.map((o) => o.max!)); return part.filter((o) => o.max === most).map((o) => [of(o, o.max!)]); // nobody can supply the rest
}
/** What one vendor costs for a set of items. This is the only place money is added up. */
export function costOf(p: Problem, v: string, picks: Pick[]): Omit<VendorCost, "share"> {
  const t = p.terms[v], goods = picks.reduce((a, x) => a + x.price * x.qty, 0);
  let charges = picks.length ? t.once : 0, discounts = 0;
  for (const x of picks) for (const r of [...t.per, ...t.perItem]) if ((r.item_code == null || r.item_code === x.c) && !(r.free_above != null && goods >= Number(r.free_above))) charges += r.kind === "per_unit" ? Number(r.amount) * x.qty : r.kind === "percent" ? (Number(r.amount) / 100) * x.price * x.qty : Number(r.amount);
  for (const d of t.deals) if (picks.length && goods >= d.min - 1e-6 && picks.length >= d.min_items) { if (d.kind === "free") charges -= d.amount; else discounts += d.amount + picks.filter((x) => !d.item || d.item === x.c).reduce((a, x) => a + (d.pct / 100) * x.price * x.qty, 0); }
  const credit = t.days == null ? 0 : (goods * (p.s.money_cost / 100) * (t.days - p.required)) / 365;
  return { vendor: v, goods, charges, discounts, credit, total: goods + charges - discounts - credit, items: picks.map((x) => x.c) };
}
type Highs = Awaited<ReturnType<typeof import("highs")["default"]>>;
let solver: Promise<Highs> | null = null;
const highs = () => (solver ??= import("highs").then((m) => m.default({ locateFile: (f: string) => path.join(process.cwd(), "node_modules", "highs", "build", f) })));
/** Tries every combination of deals on and off, and solves each one exactly. */
export async function solve(p: Problem, cap = p.s.max_share, ties = true): Promise<{ cost: number; picks: Pick[]; solved: number } | null> {
  const h = await highs(), W = p.items.map((i) => ways(p, i.code)).filter((w) => w.length); if (!W.length) return null;
  const O = W.flat(), vs = [...new Set(O.flat().map((x) => x.v))].sort(), name = (k: number) => `x${k}`, value = (k: number, v: string) => O[k].reduce((a, x) => a + (x.v === v ? x.price * x.qty : 0), 0), has = (k: number, v: string) => O[k].some((x) => x.v === v);
  // A deal is anything that switches on at an order size: a discount, or a charge that falls away.
  const deals = vs.flatMap((v) => { const t = p.terms[v], free = [...new Set([...t.per, ...t.perItem].filter((r) => r.free_above != null).map((r) => Number(r.free_above)))]; return [...t.deals.filter((d) => d.min > 0 || d.min_items > 1).map((d) => ({ v, min: d.min, items: d.min_items })), ...free.map((min) => ({ v, min, items: 0 }))]; }).filter((d, i, a) => a.findIndex((x) => x.v === d.v && x.min === d.min && x.items === d.items) === i).slice(0, 9);
  const f = (n: number) => (n < 0 ? `- ${Math.abs(n).toFixed(6)}` : `+ ${n.toFixed(6)}`), run = (on: boolean[], goal: "cost" | "simple", limit?: number) => {
    const active = (v: string, min: number, items: number) => (min <= 0 && items <= 1) || deals.some((d, i) => d.v === v && d.min === min && d.items === items && on[i]);
    const one = (o: Pick) => { const t = p.terms[o.v], val = o.price * o.qty; let c = val;
      for (const r of [...t.per, ...t.perItem]) if ((r.item_code == null || r.item_code === o.c) && !(r.free_above != null && active(o.v, Number(r.free_above), 0))) c += r.kind === "per_unit" ? Number(r.amount) * o.qty : r.kind === "percent" ? (Number(r.amount) / 100) * val : Number(r.amount);
      for (const d of t.deals) if (d.kind === "discount" && active(o.v, d.min, d.min_items) && (!d.item || d.item === o.c)) c -= (d.pct / 100) * val;
      if (t.days != null) c -= (val * (p.s.money_cost / 100) * (t.days - p.required)) / 365; return c; }, coef = O.map((w) => w.reduce((a, x) => a + one(x), 0));
    const fix = vs.map((v) => { const t = p.terms[v]; return t.once - t.deals.filter((d) => active(v, d.min, d.min_items)).reduce((a, d) => a + d.amount, 0); });
    const cost = [...coef.map((c, k) => `${f(c)} ${name(k)}`), ...fix.map((c, k) => `${f(c)} y${k}`)].join("\n "), simple = [...vs.map((_, k) => `${f(1000 + k)} y${k}`), ...O.map((w, k) => `${f(w.reduce((a, x) => a + 0.01 * (1 + vs.indexOf(x.v)), 0))} ${name(k)}`)].join("\n ");
    const goods = (v: string) => O.flatMap((_, k) => (has(k, v) ? [`${f(value(k, v))} ${name(k)}`] : [])).join(" "), count = (v: string, s: string) => O.flatMap((_, k) => (has(k, v) ? [`${s} ${name(k)}`] : [])).join(" "); let n = 0;
    const lots = [...new Set(O.flat().flatMap((x) => x.lot ?? []))].map((l) => O.flatMap((w, k) => (w[0].lot === l ? [k] : [])));
    const lp = [`Minimize\n obj: ${goal === "cost" ? cost : simple}`, "Subject To",
      ...W.map((w, i) => ` item${i}: ${w.map(() => `+ ${name(n++)}`).join(" ")} = 1`),
      ...O.flatMap((w, k) => w.map((x, j) => ` use${k}_${j}: ${name(k)} - y${vs.indexOf(x.v)} <= 0`)),
      ...vs.map((v, i) => ` used${i}: y${i} ${count(v, "-")} <= 0`),
      ...lots.flatMap((ks, i) => ks.slice(1).map((k, j) => ` lot${i}_${j}: ${name(ks[0])} - ${name(k)} = 0`)), // the whole lot, or none of it
      ...(cap < 100 ? vs.map((v, i) => ` cap${i}: ${O.map((w, k) => `${f(value(k, v) - (cap / 100) * w.reduce((a, x) => a + x.price * x.qty, 0))} ${name(k)}`).join("\n ")} <= 0`) : []),
      ...vs.flatMap((v, i) => (p.terms[v].min_order > 0 ? [` min${i}: ${goods(v)} - ${p.terms[v].min_order} y${i} >= 0`] : [])),
      ...deals.flatMap((d, i) => (on[i] ? [` deal${i}: ${goods(d.v)} >= ${d.min}`, ...(d.items > 1 ? [` deals${i}: ${count(d.v, "+")} >= ${d.items}`] : [])] : [])),
      ...(limit != null ? [` best: ${cost} <= ${limit.toFixed(6)}`] : []), "Binary", ` ${O.map((_, k) => name(k)).join(" ")} ${vs.map((_, k) => `y${k}`).join(" ")}`, "End"].join("\n");
    const r = h.solve(lp, { mip_rel_gap: 0, mip_abs_gap: 1e-6, threads: 1, random_seed: 1, output_flag: false }); if (r.Status !== "Optimal") return null;
    return { obj: r.ObjectiveValue, picks: O.filter((_, k) => (r.Columns[name(k)] as { Primal: number }).Primal > 0.5).flat() };
  };
  const total = (picks: Pick[]) => vs.reduce((a, v) => a + costOf(p, v, picks.filter((x) => x.v === v)).total, 0), combos = Array.from({ length: 1 << deals.length }, (_, m) => deals.map((_, i) => !!(m & (1 << i)))); let best: { cost: number; picks: Pick[] } | null = null;
  for (const on of combos) { const r = run(on, "cost"); if (!r) continue; const cost = total(r.picks); if (!best || cost < best.cost - 0.005) best = { cost, picks: r.picks }; }
  if (!best) return null;
  let tie: { obj: number; picks: Pick[] } | null = null; // same cost: fewest vendors, then by name
  if (ties) for (const on of combos) { const r = run(on, "simple", best.cost + 0.005); if (r && total(r.picks) <= best.cost + 0.01 && (!tie || r.obj < tie.obj)) tie = r; }
  const picks = tie?.picks ?? best.picks; return { cost: total(picks), picks, solved: combos.length };
}
export async function award(st: State, ev: Awaited<ReturnType<typeof evaluate>>, p = problem(st, ev)): Promise<Plan> {
  const order = [...st.quotes].sort((a, b) => a.label.localeCompare(b.label)).map((d) => d.id), id = (v: string) => `V${String(order.indexOf(v)).padStart(3, "0")}`, back = (v: string) => order[Number(v.slice(1))]; // names in order, so ties are settled by name
  const P: Problem = { ...p, offers: p.offers.map((o) => ({ ...o, v: id(o.v) })), terms: Object.fromEntries(Object.entries(p.terms).map(([v, t]) => [id(v), t])) };
  const none = p.items.filter((i) => !ways(p, i.code).length).map((i) => ({ item_code: i.code, why: ev.offers.filter((o) => o.item_code === i.code).map((o) => `${st.quotes.find((d) => d.id === o.vendor)?.label}: ${o.state === "hold" ? "on hold" : o.state === "out" ? "breaks a rule" : o.state === "refused" ? "refused" : "not quoted"}`).join(", ") }));
  const r = await solve(P); if (!r) {
    let low: number | undefined; if (P.offers.length && (await solve(P, 100, false))) { let a = Math.floor(p.s.max_share), b = 100; while (b - a > 1) { const m = Math.floor((a + b) / 2); if (await solve(P, m, false)) b = m; else a = m; } low = b; }
    return { ok: false, why: !P.offers.length ? "No offer is clear yet. Answer the open questions first." : low ? `No split keeps every vendor at ${p.s.max_share}% or less. The lowest limit that works is ${low}%.` : "No split meets every vendor's smallest order.", lowest_share: low, cost: 0, picks: [], short: [], vendors: [], none, solved: 0 };
  }
  const goods = r.picks.reduce((a, x) => a + x.price * x.qty, 0);
  const vendors = [...new Set(r.picks.map((x) => x.v))].sort().map((v) => { const c = costOf(P, v, r.picks.filter((x) => x.v === v)); return { ...c, vendor: back(v), share: (c.goods / goods) * 100 }; });
  return { ok: true, cost: r.cost, picks: r.picks.map((x) => ({ item_code: x.c, vendor: back(x.v), price: x.price, qty: x.qty, value: x.price * x.qty, lot: x.lot?.split("|")[1] })), short: p.items.flatMap((i) => { const got = r.picks.filter((x) => x.c === i.code).reduce((a, x) => a + x.qty, 0); return got > 0 && got < i.qty ? [{ item_code: i.code, qty: i.qty - got }] : []; }), vendors, none, solved: r.solved };
}

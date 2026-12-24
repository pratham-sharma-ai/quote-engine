// Step 4. Sums only, no AI: the same inputs always give the same price.
import { fmt, isTax } from "@/engine/compute";
import type { Ask, Calc, Charge, Flag, Item, Line, Priced, Run, State } from "./types";
import { oddPrice, pricePerPiece } from "./price";
import { norm } from "./words";

const median = (a: number[]) => { const b = [...a].sort((x, y) => x - y), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
const r2 = (x: number) => Math.round(x * 100) / 100;

/** Is the vendor's word for a spec ("BF") the same thing as the column in our list ("Board BF")? */
export function sameSpec(theirs: string, ours: string) { const words = norm(theirs).split(" ").filter((w) => w.length > 1), n = norm(ours).split(" "); return words.length > 0 && (words.every((w) => n.includes(w)) || n.every((w) => words.includes(w))); }
function specFlags(l: Line, item: Item): Flag[] {
  const out: Flag[] = [];
  for (const s of l.specs) {
    const fact = item.facts.find((f) => sameSpec(s.name, f.name));
    if (!fact) continue;
    const a = norm(s.value), b = norm(fact.value);
    if (/^\d+(\.\d+)?$/.test(b) && !a.split(" ").includes(b) && /\d/.test(a)) out.push({ kind: "spec", text: `They offer ${s.name} ${s.value}. You asked for ${fact.value}.` });
  }
  return out;
}

export function calculate(st: State): Record<string, Calc> {
  const all = Object.fromEntries(st.runs.map((r) => [r.id, one(st, r)]));
  // Last check: is any price far from last time, or from the other vendors?
  for (const r of st.runs) for (const row of all[r.id].rows) {
    if (row.price == null || r.fixes[row.code]?.price != null) continue;
    const item = st.items.find((i) => i.code === row.code)!, others = st.runs.filter((o) => o.id !== r.id).flatMap((o) => all[o.id].rows.filter((x) => x.code === row.code && x.price != null).map((x) => x.price!));
    const against = (ref: number, what: string) => { const text = oddPrice(row.price!, ref, what, st.currency); if (text) row.flags.push({ kind: "price", text }); };
    if (item.last_price) against(item.last_price, "what you paid last time"); else if (others.length > 1) against(median(others), "the other vendors");
  }
  return all;
}

function one(st: State, r: Run): Calc {
  const cur = st.currency, rows: Priced[] = [], asks: Ask[] = [], byCode = new Map(st.items.map((i) => [i.code, i]));
  const empty: Calc = { rows, missing: [], declined: [], unplaced: [], asks };
  if (r.steps.match.state !== "done") return empty;
  const rate = (c: string) => (c === cur ? 1 : st.fx[c] ?? null);
  const needRate = (c: string) => { if (rate(c) == null && !asks.some((a) => a.id === c)) asks.push({ kind: "rate", id: c, text: `They quoted in ${c}. What is 1 ${c} worth?`, unit: cur }); };
  const charges = r.charges.filter((c) => !isTax(c.label)), amount = (c: Charge) => c.typed ?? c.amount;

  // The narrower statement wins: one item beats a group, a small group beats a big one.
  const holder = new Map<string, Line>(), twice = new Map<string, Line[]>();
  const size = (l: Line) => l.match?.codes.length ?? 0;
  for (const l of r.lines.filter((x) => x.says !== "will_not_quote").sort((a, b) => size(a) - size(b))) for (const c of l.match?.codes ?? []) {
    const h = holder.get(c);
    if (!h) holder.set(c, l); else if (size(h) === size(l) && (h.price !== l.price || h.per_qty !== l.per_qty)) { twice.set(c, [...(twice.get(c) ?? [h]), l]); holder.set(c, l); }
  }
  const work: { row: Priced; base: number | null; item: Item }[] = [];
  for (const l of r.lines) for (const code of l.match?.codes ?? []) {
    const item = byCode.get(code); if (!item || holder.get(code) !== l) continue;
    const row: Priced = { line_id: l.id, code, price: null, steps: [], plus: [], flags: [], settled: false }; rows.push(row);
    const flag = (kind: Flag["kind"], text: string) => row.flags.push({ kind, text });
    if (l.proof && !l.proof.ok) flag("proof", l.proof.text);
    if (l.doubt) flag("reading", l.doubt);
    if (!l.match!.sure) flag("match", l.match!.why);
    if (twice.has(code)) flag("twice", `They gave ${twice.get(code)!.length} prices for this. We used the last one.`);
    row.flags.push(...specFlags(l, item));
    let x: number | null = null;
    if (l.says === "same_as_before") { x = item.last_price; row.steps.push(x == null ? "No last price in your list" : `Last price ${fmt(x, cur)}`); flag("before", "They wrote no number. We used the last price you paid."); }
    else if (l.price != null) {
      const f = rate(l.currency); if (f == null) needRate(l.currency);
      const p = pricePerPiece(l, item, f, cur);
      x = p.price; row.steps.push(...p.steps); if (p.problem) flag("unit", p.problem);
    }
    work.push({ row, base: x, item });
  }
  const total = work.reduce((a, w) => a + (w.base ?? 0) * (w.item.qty ?? 0), 0);
  const extra = new Map<Priced, number>();
  for (const c of charges) {
    const hit = work.filter((w) => c.codes == null || c.codes.includes(w.row.code)); if (!hit.length) continue;
    const a = amount(c), unit = { per_piece: `per ${hit[0].item.unit}`, per_kg: "per kg", once_per_item: "per item, once", once_total: "in total", percent: "%" }[c.kind];
    if (a == null) { asks.push({ kind: "charge", id: c.id, text: `${c.label} is extra, but they gave no amount.`, unit }); for (const w of hit) w.row.plus.push(c.label.toLowerCase()); continue; }
    const f = c.kind === "percent" || c.typed != null ? 1 : rate(c.currency); if (f == null) { needRate(c.currency); continue; }
    for (const { row, base, item } of hit) {
      if (base == null) continue;
      if (c.kind === "per_kg" && !item.weight_kg || c.kind === "once_per_item" && !item.qty) { row.plus.push(c.label.toLowerCase()); continue; }
      const add = a * f * (c.kind === "per_piece" ? 1 : c.kind === "per_kg" ? item.weight_kg! : c.kind === "once_per_item" ? 1 / item.qty! : c.kind === "percent" ? base / 100 : total ? base / total : 0);
      extra.set(row, (extra.get(row) ?? 0) + add); if (add) row.steps.push(`+ ${fmt(add, cur)} ${c.label.toLowerCase()}`);
    }
  }
  for (const { row, base } of work) {
    const fix = r.fixes[row.code];
    if (fix?.price != null) { row.price = r2(fix.price); row.steps = ["You typed this price"]; row.flags = []; row.plus = []; }
    else if (base != null) row.price = r2(base + (extra.get(row) ?? 0));
    row.settled = !!fix;
  }
  const declined = new Set(r.lines.filter((l) => l.says === "will_not_quote").flatMap((l) => l.match?.codes ?? []));
  const priced = new Set(rows.map((x) => x.code)), missing = st.items.filter((i) => !priced.has(i.code)).map((i) => i.code);
  return { rows, asks, declined: missing.filter((c) => declined.has(c)), missing: missing.filter((c) => !declined.has(c)), unplaced: r.lines.filter((l) => !l.match?.codes.length && l.says !== "will_not_quote").map((l) => l.id) };
}

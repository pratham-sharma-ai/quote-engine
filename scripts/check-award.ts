// The optimiser against brute force: on small made-up cases both must find the same lowest cost.
import { costOf, solve, ways, type Pick, type Problem } from "../src/flow/award";
let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648), pick = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
async function main() {
  let bad = 0, none = 0, slow = 0; const N = 150;
  for (let t = 0; t < N; t++) {
    const V = ["a", "b", "c", "d"].slice(0, pick(2, 4)), items = Array.from({ length: pick(3, 6) }, (_, i) => ({ code: `i${i}`, qty: pick(1, 50) * 10 }));
    const p: Problem = { items, required: 30, s: { max_share: [50, 60, 75, 100][pick(0, 3)], price_alert: 15, money_cost: 12 }, offers: items.flatMap((i) => { const b = pick(10, 200); return V.filter(() => rnd() < 0.85).map((v) => ({ v, c: i.code, price: b * (0.8 + rnd() * 0.4), max: rnd() < 0.2 ? Math.floor(i.qty * 0.6) : undefined })); }),
      terms: Object.fromEntries(V.map((v) => [v, { days: rnd() < 0.2 ? null : pick(0, 90), min_order: rnd() < 0.2 ? pick(100, 9000) : 0, once: rnd() < 0.3 ? pick(100, 4000) : 0, per: rnd() < 0.4 ? [{ kind: rnd() < 0.5 ? "per_unit" : "percent", amount: pick(1, 5), item_code: rnd() < 0.5 ? "i1" : null, free_above: rnd() < 0.5 ? pick(1000, 30000) : null }] : [], perItem: rnd() < 0.3 ? [{ kind: "once_per_item", amount: pick(50, 900), item_code: null }] : [],
        deals: rnd() < 0.5 ? [{ kind: "discount" as const, pct: pick(1, 9), amount: rnd() < 0.3 ? pick(10, 500) : 0, min: pick(500, 40000), min_items: rnd() < 0.3 ? 2 : 0, item: rnd() < 0.2 ? "i0" : null, saves: () => 0 }] : [] }])) };
    if (rnd() < 0.5) { const lot = p.offers.filter((o) => o.v === V[0] && o.max == null).slice(0, 2); if (lot.length === 2) for (const o of lot) Object.assign(o, { lot: "L", lotn: 2 }); }
    const codes = items.map((i) => i.code).filter((c) => ways(p, c).length); let best = Infinity;
    const go = (k: number, got: Pick[]) => {
      if (k === codes.length) {
        const c = V.map((v) => costOf(p, v, got.filter((x) => x.v === v))), goods = c.reduce((a, x) => a + x.goods, 0);
        if (c.some((x) => x.goods > (goods * p.s.max_share) / 100 + 1e-6 || (x.items.length && x.goods < p.terms[x.vendor].min_order - 1e-6))) return;
        if (got.filter((x) => x.lot).length === 1) return;
        best = Math.min(best, c.reduce((a, x) => a + x.total, 0)); return;
      }
      for (const w of ways(p, codes[k])) go(k + 1, [...got, ...w]);
    };
    go(0, []); const s = Date.now(), r = await solve(p); slow = Math.max(slow, Date.now() - s);
    if (best === Infinity) none++;
    if ((r == null) !== (best === Infinity) || (r && Math.abs(r.cost - best) > 0.02)) { bad++; console.log("DIFFERENT", t, r?.cost, best, p.s.max_share); }
  }
  console.log(`${N - bad} of ${N} the same as trying everything (${none} have no answer). Slowest ${slow} ms`); process.exit(bad ? 1 : 0);
}
void main();

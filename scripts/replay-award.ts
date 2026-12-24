// Works out the award on a re-read copy, with answers from a JSON file. No AI. Usage: RFX_ROOT=<folder> npx tsx --tsconfig tsconfig.json scripts/replay-award.ts <answers.json> [max share]
import fs from "node:fs";
import { award, evaluate } from "../src/flow/award";
import { load } from "../src/flow/store";
async function main() {
  const st = load(); st.answers = JSON.parse(fs.readFileSync(process.argv[2], "utf8")); st.settings.max_share = Number(process.argv[3] ?? 60);
  const ev = await evaluate(st), nm = (v: string) => st.quotes.find((q) => q.id === v)?.label ?? v;
  for (const x of ev.questions) console.log(`${x.answer == null ? (x.holds ? "??" : " ?") : "ok"} ${x.key} | ${x.about} | ${x.title} | ${x.why} | ${x.options.map((o) => o.value).join(" / ")} => ${x.answer ?? ""}`);
  const bad = ev.checks.filter((c) => c.result !== "pass"); console.log("\nchecks", ev.checks.length); for (const c of bad) console.log(" ", c.result, c.must ? "must" : "", nm(c.vendor), c.item_code ?? "", `R${c.rule_no}`, c.said ?? "");
  for (const o of ev.offers) if (o.lot || o.max || o.min) console.log("offer", nm(o.vendor), o.item_code, o.state, o.price?.toFixed(2), JSON.stringify({ lot: o.lot, total: o.lot_total, max: o.max, min: o.min }), o.why.join("; "));
  const p = await award(st, ev), p2 = await award(st, ev); console.log("\nsame twice", JSON.stringify(p) === JSON.stringify(p2), "ok", p.ok, p.why ?? "", "lowest share", p.lowest_share ?? "", "cost", p.cost);
  for (const x of p.picks) console.log(" ", x.item_code, nm(x.vendor), x.qty, x.price.toFixed(2), x.lot ?? ""); for (const v of p.vendors) console.log(" ", nm(v.vendor), v.total.toFixed(0), v.share.toFixed(1)); console.log("nobody", p.none, "short", p.short);
}
main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });

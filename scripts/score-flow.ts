// Every price from the sample files against our own answer key. The key is used only here.
import { VENDOR_BY_ID } from "../src/data/company-seed";
import { allTruth } from "../src/data/vendor-quotes-truth";
import { runAward } from "../src/flow/advise";
import { award, evaluate } from "../src/flow/award";
import { change, load } from "../src/flow/store";
async function main() {
  if (process.argv[2] === "skip") change((s) => { s.answers["rule:4"] = "skip"; });
  const st = load(), ev = await evaluate(st); let ok = 0, all = 0, silent = 0;
  for (const t of allTruth()) {
    const d = st.quotes.find((x) => x.label.toLowerCase().startsWith(VENDOR_BY_ID.get(t.vendor_id)!.vendor_name.toLowerCase().split(" ").slice(0, 2).join(" "))); if (!d) { console.log("no file for", t.vendor_id); continue; }
    const i = ev.db.rfx_items.find((x) => String(x.item_code).endsWith(t.sku_id.slice(-3)))!, r = ev.db.quotes.find((x) => x.vendor === d.id && x.item_code === i.item_code), w = Number(String(i.spec).match(/weight kg: ([\d.]+)/i)?.[1]), raw = t.raw_quoted_value;
    const want = t.raw_uom === "missing" || t.raw_uom === "same_as_q4" || raw == null ? null : ({ per_box: raw, per_100_pcs: raw / 100, per_bundle_25: raw / 25, per_kg: raw * w, usd_per_1000: (raw / 1000) * 85 } as Record<string, number>)[t.raw_uom];
    all++; const got = r?.price_inr == null ? null : Number(r.price_inr); if (want == null ? got == null : got != null && Math.abs(got - want) < 0.006) { ok++; continue; }
    const asked = ev.questions.some((q) => q.key.includes(`${d.id}:${i.item_code}`)); if (!asked) silent++; console.log(`${d.label} / ${i.name}: file says ${raw} ${t.raw_uom} = ${want}; we have ${got} ${asked ? "ASKED" : "NOT FLAGGED"} | ${r?.source}`);
  }
  console.log(`${ok} of ${all} right. Wrong and not flagged: ${silent}`);
  console.log("questions", ev.questions.length); for (const q of ev.questions) console.log(`  [${q.about}] ${q.title} | ${q.why.slice(0, 110)} | ${q.options.map((o) => o.label).join(" / ")}`);
  const t0 = Date.now(), a = await award(st, ev), b = await award(st, await evaluate(st)); console.log("award", a.ok, a.why ?? "", a.cost, a.vendors.map((v) => [st.quotes.find((d) => d.id === v.vendor)?.label, v.items.length, Math.round(v.total), v.share.toFixed(1)]), "none", a.none.length, "same twice", JSON.stringify(a) === JSON.stringify(b), Date.now() - t0, "ms");
  const t1 = Date.now(); await runAward(); console.log("with suggestions", Date.now() - t1, "ms"); for (let i = 0; i < 60 && load().result?.tips_state === "run"; i++) await new Promise((r) => setTimeout(r, 1000));
  for (const t of load().result!.tips) console.log("  tip", t.saving, t.title, "|", t.note.slice(0, 120), "|", t.message?.slice(0, 200));
}
main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });

// Reads the files of a saved run again, in a separate folder, and works out the award. Usage: RFX_ROOT=<folder> npx tsx --tsconfig tsconfig.json scripts/replay.ts <saved flow folder>
import fs from "node:fs";
import path from "node:path";
import type { State } from "../src/flow/types";
import { makeChecks } from "../src/flow/rules";
import { readQuote, readRfx, run } from "../src/flow/read";
import { change, load, put } from "../src/flow/store";
const from = process.argv[2], old = JSON.parse(fs.readFileSync(path.join(from, "state.json"), "utf8")) as State, t = Date.now(), secs = () => `${((Date.now() - t) / 1000).toFixed(0)}s`;
const file = (key: string) => { const f = fs.readdirSync(path.join(from, "files")).find((x) => x.includes(key) && !x.includes("-cut-"))!; return put(f.replace(`-${key}`, ""), fs.readFileSync(path.join(from, "files", f))); };
async function main() {
  const rfx = file(old.rfx!.id), quotes = old.quotes.map((q) => file(q.id));
  change((s) => { s.rfx = rfx; s.quotes = quotes; });
  await run(rfx, async (d) => { await readRfx(d); console.log("rfx", secs()); await makeChecks(); }); console.log("checks", secs());
  await Promise.all(load().quotes.map((d) => run(d, readQuote))); console.log("quotes", secs());
  const s = load();
  for (const c of s.checks) console.log(JSON.stringify(c).slice(0, 1200));
  for (const d of [s.rfx!, ...s.quotes]) { console.log(`\n== ${d.label} ${d.state} ${d.error ?? ""} rows ${d.rows} agreed ${d.agreed} fixed ${d.fixed}`); for (const o of d.open) console.log(`  ?? ${o.key} | ${o.title} (${o.why}) ${o.options.map((y) => y.label).join(" | ")}`); }
}
main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });

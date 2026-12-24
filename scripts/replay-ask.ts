// Asks questions on a re-read copy. Usage: RFX_ROOT=<folder> npx tsx --tsconfig tsconfig.json scripts/replay-ask.ts <answers.json> "<question>" ...
import fs from "node:fs";
import { answerQuestion, runAward } from "../src/flow/advise";
import { change, load } from "../src/flow/store";
async function main() {
  change((s) => { s.answers = JSON.parse(fs.readFileSync(process.argv[2], "utf8")); }); await runAward();
  for (let i = 0; i < 90 && load().result?.tips_state === "run"; i++) await new Promise((r) => setTimeout(r, 1000));
  for (const q of process.argv.slice(3)) { const t = Date.now(); await answerQuestion(q); const x = load().qa.at(-1)!; console.log(`\nQ ${q}\n${((Date.now() - t) / 1000).toFixed(0)}s ${x.state}: ${x.answer}\n${x.sql}\nrows ${x.rows?.length}`); for (const r of (x.rows ?? []).slice(0, 12)) console.log("  ", r.join(" | ").slice(0, 260)); }
}
main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });

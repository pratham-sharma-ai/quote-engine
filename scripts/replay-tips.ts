// Prints the suggestions for a re-read copy, with the AI's wording. Usage: RFX_ROOT=<folder> npx tsx --tsconfig tsconfig.json scripts/replay-tips.ts <answers.json>
import fs from "node:fs";
import { runAward } from "../src/flow/advise";
import { change, load } from "../src/flow/store";
async function main() {
  change((s) => { s.answers = JSON.parse(fs.readFileSync(process.argv[2], "utf8")); }); await runAward();
  for (let i = 0; i < 90 && load().result?.tips_state === "run"; i++) await new Promise((r) => setTimeout(r, 1000));
  const r = load().result!; console.log(r.plan.cost, r.tips_state); for (const t of r.tips) console.log(`\n${t.saving} | ${t.ask}\n  ${t.title}\n  ${t.message}`);
}
main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });

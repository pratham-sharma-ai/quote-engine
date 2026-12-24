// Which numbers in each check did the buyer never write? Usage: npx tsx --tsconfig tsconfig.json scripts/check-invented.ts
import { inventedNumbers } from "../src/checks/database";
import { loadChecks } from "../src/checks/store";
console.log(inventedNumbers("SELECT x*2 > 10, '99' WHERE a>=45 AND b<=0.10*c2", "45 days"), "should be 2, 10, 0.10");
for (const r of loadChecks().rules) console.log(r.plain, inventedNumbers(r.sql, [r.quote, ...r.decided].join(" ")));
process.exit(0);

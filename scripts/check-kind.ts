// Does the app notice a file in the wrong place? Usage: RFX_ROOT=<empty folder> npx tsx ... scripts/check-kind.ts <rfx|quote>=<file> ...
import fs from "node:fs";
import path from "node:path";
import { openFile } from "../src/flow/files";
import { rightKind } from "../src/flow/read";
import { DIR, change, put } from "../src/flow/store";
async function main() {
  await Promise.all(process.argv.slice(2).map(async (a) => { const [is, file] = a.split("="), d = put(path.basename(file), fs.readFileSync(file)); change((s) => { s.quotes.push(d); }); const o = await openFile(path.join(DIR(), d.file)), x = { ...d, ...o };
    for (const slot of ["rfx", "quote"] as const) { const stopped = await rightKind(x, slot).then(() => false, () => true); console.log(o.photo ? "photo, not checked" : stopped === (slot !== is) ? "right" : "WRONG", "|", slot, "box |", stopped ? "stopped" : "accepted", "|", d.name); } }));
}
main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });

// Runs the whole flow on our own sample files, in a separate folder. Usage: RFX_ROOT=<folder> npx tsx --tsconfig tsconfig.json scripts/try-flow.ts rfx|quotes|show
import fs from "node:fs";
import path from "node:path";
import PDFDocument from "pdfkit";
import * as XLSX from "xlsx";
import samples from "../src/data/sample-replies.json";
import { makeChecks } from "../src/flow/rules";
import { readQuote, readRfx, run } from "../src/flow/read";
import { change, load, put } from "../src/flow/store";
const step = process.argv[2], secs = (t: number) => `${((Date.now() - t) / 1000).toFixed(0)}s`;
async function pdf() {
  const wb = XLSX.read(fs.readFileSync("public/sample-company/carton-list.xlsx")), rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[wb.SheetNames[0]]);
  const doc = new PDFDocument({ margin: 36, size: "A4" }), parts: Buffer[] = []; doc.on("data", (b) => parts.push(b)); const end = new Promise((r) => doc.on("end", r));
  doc.fontSize(14).text("REQUEST FOR QUOTES: PRINTED CARTONS").fontSize(9).text("Company A (made-up). Delivery: Howrah. Currency INR. Prices without GST. Use USD 1 = Rs. 85.").moveDown();
  for (const r of rows) doc.fontSize(7.5).text(Object.entries(r).map(([k, v]) => `${k}: ${v}`).join("  |  ")).moveDown(0.2);
  doc.moveDown().fontSize(9); for (const t of ["1. (Must) Every carton must be priced, or clearly refused.", "2. (Must) Ply must be exactly as asked, and board strength (BF) the same as asked or higher.", "3. (Must) Payment terms must be 30 days or longer.", "4. (Must) Vendors must be able to deliver at reasonable notice.", "5. (Preferred) A certificate for food-grade ink.", "6. Quotes must reach us by 5 January 2027."]) doc.text(t);
  doc.end(); await end; return Buffer.concat(parts);
}
async function main() {
  const t = Date.now();
  if (step === "rfx") { const d = put("carton-rfx.pdf", await pdf()); change((s) => { s.rfx = d; s.quotes = []; }); await run(d, async (x) => { await readRfx(x); console.log("read", secs(t)); await makeChecks(); }); }
  if (step === "quotes") { const only = process.argv[3]; const docs = Object.values(samples).map((f) => f[0]).filter((f) => !only || f.includes(only)).map((f) => put(f, fs.readFileSync(path.join("public/sample-quotes", f)))); change((s) => { s.quotes = docs; }); await Promise.all(docs.map((d) => run(d, readQuote))); }
  const s = load();
  for (const d of [s.rfx, ...s.quotes]) if (d && (step === "show" || (step === "rfx") === (d === s.rfx))) { console.log(`\n== ${d.label} ${d.state} ${d.error ?? ""} rows ${d.rows} agreed ${d.agreed} fixed ${d.fixed} ${((d.ms ?? 0) / 1000).toFixed(0)}s`); for (const x of d.steps) console.log(`  ${x.who}: ${x.say} [${x.state} ${((x.ms ?? 0) / 1000).toFixed(1)}s]${x.detail?.length ? `\n      ${x.detail.slice(0, 14).join("\n      ")}` : ""}`); for (const o of d.open) console.log(`  ?? ${o.title} (${o.why}) ${o.options.map((y) => y.label).join(" | ")}`); }
  if (step === "rfx") for (const c of s.checks) console.log(c);
  console.log(secs(t));
}
main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });

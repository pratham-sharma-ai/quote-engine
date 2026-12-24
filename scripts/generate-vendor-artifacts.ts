// Generates the 5 messy vendor files in public/sample-quotes/ from ground truth.
// Run: npm run generate-artifacts
import fs from "node:fs";
import path from "node:path";
import * as XLSX from "xlsx";
import PDFDocument from "pdfkit";
import { Document, Packer, Paragraph, TextRun, AlignmentType } from "docx";
import sharp from "sharp";
import { SKUS } from "../src/data/company-seed";
import {
  BENGAL_PER_100,
  EASTERN_FOOTNOTES,
  GANESH_SMUDGES,
  HOOGHLY_USD,
  bengalTruth,
  easternTruth,
  ganeshTruth,
  suryaTruth,
} from "../src/data/vendor-quotes-truth";

const OUT = path.join(process.cwd(), "public", "sample-quotes");
fs.mkdirSync(OUT, { recursive: true });
const sku = (id: string) => SKUS.find((s) => s.sku_id === id)!;
const short = (id: string) => sku(id).product_name.split(" (")[0];
const fmt = (n: number) => n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// ---------------------------------------------------------------- V1 Bengal .xlsx
function bengal() {
  const informal: Record<string, string> = {
    "CA-COR-001": "Cream Crkr 200g MC", "CA-COR-002": "Cream Crkr 400g Fam MC", "CA-COR-005": "Crkr Rs10 pouch MC 5ply",
    "CA-COR-010": "Milk Bisc Rs5 MC", "CA-COR-016": "Butter Rusk Hvy MC", "CA-COR-029": "Export 7ply ctn", "CA-COR-030": "Partition pad set 5ply",
  };
  const cover = [
    ["BENGAL CORRUGATORS PVT. LTD."],
    ["Plot 14, Industrial Estate, Howrah 711 101 · GSTIN 19AAACB****1Z5"],
    [],
    ["To: Category Buyer — Packaging, Company A (East Hub)"],
    ["Ref: Your RFQ RFX-CA-2027-Q1-COR dated 18-Dec-2026"],
    ["Date: 21-Dec-2026"],
    [],
    ["Commercial terms"],
    ["Delivery", "Gate delivered Plant 1 & Plant 2 (Howrah), freight inclusive"],
    ["GST", "12% extra as applicable (see Pricing_Schedule col G)"],
    ["Payment", "45 days from GRN"],
    ["Validity", "Rates valid for Q1 FY27 (Apr–Jun 2027)"],
    ["Board", "Rusk & Cake Slice master cartons on BF-22 virgin liner as per your SOP v3.2"],
    ["Note", "Some items are quoted per 100 pcs as per our standard price list — kindly check UOM column."],
  ];
  const rows: (string | number)[][] = [
    ["BENGAL CORRUGATORS PVT. LTD. — PRICE SCHEDULE"],
    ["Corrugated boxes for Company A East Hub · Q1 FY27"],
    ["(all rates ex-GST)"],
    [],
    ["Sl", "Your Ref", "Item", "Ply", "BF", "Rate", "UOM", "GST %", "Remarks"],
  ];
  bengalTruth().forEach((l, i) => {
    const s = sku(l.sku_id);
    const per100 = BENGAL_PER_100.has(Number(l.sku_id.slice(-3)));
    rows.push([
      i + 1,
      l.sku_id.replace("CA-COR-", "COR-"),
      informal[l.sku_id] ?? short(l.sku_id),
      s.ply,
      l.extracted_bf!,
      l.raw_quoted_value!,
      per100 ? "Rs/100 pcs" : "Rs/box",
      "12%",
      per100 ? "std list price" : "",
    ]);
  });
  rows.push([], ["", "", "Prepared by: S. Ghosh, Sales Office", "", "", "", "", "", ""]);
  const wb = XLSX.utils.book_new();
  const ws1 = XLSX.utils.aoa_to_sheet(cover);
  ws1["!cols"] = [{ wch: 18 }, { wch: 80 }];
  const ws2 = XLSX.utils.aoa_to_sheet(rows);
  ws2["!merges"] = [0, 1, 2].map((r) => ({ s: { r, c: 0 }, e: { r, c: 8 } }));
  ws2["!cols"] = [{ wch: 4 }, { wch: 10 }, { wch: 30 }, { wch: 5 }, { wch: 5 }, { wch: 10 }, { wch: 11 }, { wch: 7 }, { wch: 16 }];
  XLSX.utils.book_append_sheet(wb, ws1, "Cover_Summary");
  XLSX.utils.book_append_sheet(wb, ws2, "Pricing_Schedule");
  XLSX.writeFile(wb, path.join(OUT, "bengal-corrugators-quote.xlsx"));
}

// ---------------------------------------------------------------- V2 Eastern .pdf
function eastern(): Promise<void> {
  return new Promise((resolve) => {
    const doc = new PDFDocument({ size: "A4", margin: 50 });
    const stream = fs.createWriteStream(path.join(OUT, "eastern-packwell-proposal.pdf"));
    doc.pipe(stream);
    const lines = easternTruth();
    const header = () => {
      doc.rect(0, 0, 595, 70).fill("#0f3d5e");
      doc.fill("#ffffff").font("Helvetica-Bold").fontSize(18).text("EASTERN PACKWELL INDUSTRIES", 50, 22);
      doc.font("Helvetica").fontSize(8.5).text("NH-2 Service Road, Dankuni, Hooghly 712 311  ·  ISO 9001:2015  ·  NABL-accredited lab", 50, 46);
      doc.fill("#111111");
      doc.y = 95;
    };
    const table = (from: number, to: number) => {
      const cols = [50, 125, 360, 400, 440];
      doc.font("Helvetica-Bold").fontSize(9);
      ["Item code", "Description", "Ply", "BF", "Rate (Rs/box)"].forEach((h, i) => doc.text(h, cols[i], doc.y, { continued: false, lineBreak: false }));
      doc.moveDown(1.2);
      doc.moveTo(50, doc.y - 4).lineTo(545, doc.y - 4).strokeColor("#999999").stroke();
      doc.font("Helvetica").fontSize(9);
      for (const l of lines.slice(from, to)) {
        const y = doc.y;
        const s = sku(l.sku_id);
        doc.text(l.sku_id, cols[0], y, { lineBreak: false });
        doc.text(short(l.sku_id), cols[1], y, { lineBreak: false, width: 230 });
        doc.text(String(s.ply), cols[2], y, { lineBreak: false });
        doc.text(String(l.extracted_bf), cols[3], y, { lineBreak: false });
        doc.text(fmt(l.raw_quoted_value!), cols[4], y, { lineBreak: false });
        doc.y = y + 17;
      }
    };
    // Page 1
    header();
    doc.font("Helvetica").fontSize(10).text("To: Category Buyer — Packaging, Company A (East Hub)\nRef: RFX-CA-2027-Q1-COR  ·  Date: 21 December 2026");
    doc.moveDown();
    doc.text("Dear Sir/Madam,\nThank you for your enquiry and the reminder on WhatsApp. We are pleased to offer our most competitive rates for your Q1 FY27 corrugated requirement. Rates below are firm for the quarter and delivered to your plants*.");
    doc.moveDown();
    table(0, 15);
    doc.moveDown().fontSize(8).fill("#555555").text("* Subject to terms on page 3.");
    // Page 2
    doc.addPage();
    header();
    table(15, 30);
    doc.moveDown().font("Helvetica-Bold").fontSize(10).fill("#111111").text("Why Eastern Packwell?");
    doc.font("Helvetica").fontSize(9.5).text("· 6 own trucks, 48-hour gate delivery to Howrah plants\n· In-house die-cutting for display trays\n· Food-grade water-based flexo inks (certificate enclosed)\n· 94% OTIF over the last four quarters");
    // Page 3: the fine print
    doc.addPage();
    header();
    doc.font("Helvetica-Bold").fontSize(10).text("Terms & Conditions");
    doc.font("Helvetica").fontSize(9).text("1. Prices are ex-GST; GST @12% extra.\n2. Payment: 45 days from date of invoice.\n3. Validity: Q1 FY27.\n4. Quantity tolerance ±10%.\n5. Disputes subject to Kolkata jurisdiction.");
    doc.moveDown(2);
    doc.font("Helvetica").fontSize(7.5).fill("#8a8a8a");
    for (const f of Object.values(EASTERN_FOOTNOTES)) doc.text(f.replace(/₹/g, "Rs. "), { width: 495 }).moveDown(0.3);
    doc.moveDown(3).fontSize(9).fill("#111111").text("For Eastern Packwell Industries\n\nAuthorised Signatory");
    doc.end();
    stream.on("finish", () => resolve());
  });
}

// ---------------------------------------------------------------- V3 Surya .docx
async function surya() {
  const ls = suryaTruth();
  const rate = (id: string) => ls.find((l) => l.sku_id === id)!.raw_quoted_value!;
  const phr = (ids: string[]) =>
    ids.map((id, i) => `${i === ids.length - 1 && ids.length > 1 ? "and " : ""}Rs. ${rate(id).toFixed(2)} for the ${short(id)}`).join(", ");
  const g = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => `CA-COR-${String(a + i).padStart(3, "0")}`);
  const paras = [
    "Dear Sir,",
    "With reference to your RFQ RFX-CA-2027-Q1-COR and your kind follow-up call last week, we are pleased to submit our commercial offer for the Q1 FY27 quarter. All prices below are per box, delivered to your Plant 1 and Plant 2 gates in Howrah, exclusive of GST.",
    `For your Crackers family, we confirm ${phr(g(1, 5))}.`,
    `For the Marie and Digestive range, our rates are ${phr(g(6, 10))}.`,
    `Coming to the Cookies and Savoury cartons, we can offer ${phr(g(11, 15))}.`,
    `For the Rusk heavy master cartons we have priced on BF-22 virgin kraft liner as per your revised monsoon specification: ${phr(g(16, 20))}.`,
    "We regret that we are unable to quote for the three die-cut Cake Slice display trays (Fruit, Choco and Milk), as we do not have a flatbed die-cutter at our Jamshedpur unit at present. We hope to add this capability next year.",
    `For the Cake Slice Master Shipper and the Cream Roll carton, our rates are ${phr(["CA-COR-024", "CA-COR-025"])}.`,
    `Lastly, for the specialty and export items: ${phr(g(26, 30))}.`,
    "Commercial terms: payment 60 days from invoice. We additionally offer a 1.5% prompt-schedule discount if monthly release orders are placed before the 5th of each month. Delivery by 3PL to both plants within 72 hours of schedule.",
    "Thanking you and assuring you of our best services,\nFor Surya Kraft & Cartons, Jamshedpur\n(Marketing Department)",
  ];
  const doc = new Document({
    sections: [{
      children: [
        new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "SURYA KRAFT & CARTONS", bold: true, size: 32 })] }),
        new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "Adityapur Industrial Area, Jamshedpur 831 013", size: 18 })] }),
        new Paragraph({ children: [new TextRun({ text: "Date: 22.12.2026", size: 20 })] }),
        ...paras.map((p) => new Paragraph({ spacing: { after: 200 }, children: p.split("\n").map((t, i) => new TextRun({ text: t, size: 22, break: i ? 1 : 0 })) })),
      ],
    }],
  });
  fs.writeFileSync(path.join(OUT, "surya-kraft-commercial.docx"), await Packer.toBuffer(doc));
}

// ---------------------------------------------------------------- V4 Ganesh .jpg (tilted WhatsApp photo)
async function ganesh() {
  const names: Record<string, string> = {
    "CA-COR-001": "Cream Crk 200g MC", "CA-COR-002": "Cream Crk 400g Fam", "CA-COR-003": "Herbs Crk 200g", "CA-COR-004": "Spiced Crk 200g",
    "CA-COR-005": "Crk Rs10 pouch 5ply", "CA-COR-006": "Marie 250", "CA-COR-007": "Marie 300 eco", "CA-COR-008": "SF Marie 200",
    "CA-COR-009": "Digestive 250", "CA-COR-010": "Milk Bisc Rs5 5ply", "CA-COR-011": "Ginger 250", "CA-COR-012": "Ginger Rs10 5ply",
    "CA-COR-013": "S&S Crk 180", "CA-COR-014": "S&S Family 700 5ply", "CA-COR-015": "Saunf 180", "CA-COR-016": "Butter Rusk 200",
    "CA-COR-017": "Milk Rusk 200", "CA-COR-018": "Prem Rusk 300", "CA-COR-019": "Cake Rusk 150", "CA-COR-020": "SF Rusk 200",
    "CA-COR-024": "Cake Slice Master 5ply", "CA-COR-025": "Cream Roll 50g", "CA-COR-030": "Partition pad 5ply",
  };
  const corrected = new Set(["CA-COR-003", "CA-COR-012", "CA-COR-025"]);
  const lines = ganeshTruth().filter((l) => l.raw_uom !== "missing");
  const W = 900, rowH = 44, top = 250;
  const H = top + lines.length * rowH + 190;
  const hand = "Segoe Print, Comic Sans MS, cursive";
  let body = "";
  lines.forEach((l, i) => {
    const y = top + i * rowH;
    const bundle = l.raw_uom === "per_bundle_25";
    const val = l.raw_quoted_value!;
    body += `<text x="60" y="${y}" font-size="26" font-family="Courier New, monospace" fill="#1d1d1d">${`${i + 1}. ${names[l.sku_id]} `.padEnd(31, ".").replace(/&/g, "&amp;")}</text>`;
    body += `<line x1="55" y1="${y + 12}" x2="${W - 55}" y2="${y + 12}" stroke="#9fb4c7" stroke-width="1"/>`;
    const smudge = GANESH_SMUDGES[l.sku_id];
    if (smudge) {
      // Ambiguous digits: true and misread glyphs overlaid, then smeared.
      const t = smudge.trueValue.toFixed(2), m = smudge.misread.toFixed(2);
      body += `<g filter="url(#smear)"><text x="545" y="${y}" font-size="30" font-family="Courier New, monospace" fill="#222" opacity="0.62">${t}</text>`;
      body += `<text x="545" y="${y}" font-size="30" font-family="Courier New, monospace" fill="#222" opacity="0.5">${m}</text></g>`;
      body += `<ellipse cx="557" cy="${y - 9}" rx="22" ry="17" fill="#6b5a3e" opacity="0.28" filter="url(#blur6)"/>`;
      body += `<text x="650" y="${y}" font-size="22" font-family="Courier New, monospace" fill="#1d1d1d">/-</text>`;
    } else if (corrected.has(l.sku_id)) {
      const old = (val + 0.4).toFixed(2);
      body += `<text x="545" y="${y}" font-size="28" font-family="Courier New, monospace" fill="#1d1d1d">${old}</text>`;
      body += `<line x1="537" y1="${y - 10}" x2="640" y2="${y - 6}" stroke="#c0262d" stroke-width="3"/>`;
      body += `<text x="655" y="${y + 2}" font-size="30" font-family="${hand}" fill="#1f3fa8" transform="rotate(-4 655 ${y})">${val.toFixed(2)}</text>`;
    } else {
      body += `<text x="545" y="${y}" font-size="28" font-family="Courier New, monospace" fill="#1d1d1d">${bundle ? `${val.toFixed(0)}/bdl` : val.toFixed(2)}</text>`;
      if (bundle) body += `<text x="690" y="${y}" font-size="18" font-family="${hand}" fill="#1f3fa8">(25 pcs)</text>`;
    }
  });
  const card = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
    <defs>
      <filter id="smear"><feGaussianBlur stdDeviation="1.6"/></filter>
      <filter id="blur6"><feGaussianBlur stdDeviation="6"/></filter>
    </defs>
    <rect width="${W}" height="${H}" fill="#f6f1e4"/>
    <text x="${W / 2}" y="80" text-anchor="middle" font-size="40" font-weight="bold" font-family="Courier New, monospace" fill="#111">SHREE GANESH BOX WORKS</text>
    <text x="${W / 2}" y="118" text-anchor="middle" font-size="22" font-family="Courier New, monospace" fill="#333">Sankrail, Howrah  ·  Mob 98XXXXXX21</text>
    <text x="60" y="175" font-size="24" font-family="Courier New, monospace" fill="#111">RATE LIST — Corrugated (for Company A)   Dt 21/12/26</text>
    <text x="545" y="215" font-size="22" font-family="Courier New, monospace" fill="#555">Rate Rs</text>
    ${body}
    <text x="60" y="${H - 110}" font-size="30" font-family="${hand}" fill="#1f3fa8" transform="rotate(-2 60 ${H - 110})">Rate ex-Sankrail godown, GST extra, cash/15d</text>
    <text x="60" y="${H - 60}" font-size="24" font-family="${hand}" fill="#1f3fa8">- Ganesh da</text>
  </svg>`;
  const cardPng = await sharp(Buffer.from(card)).png().toBuffer();
  const rotated = await sharp(cardPng).rotate(-7, { background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  const rMeta = await sharp(rotated).metadata();
  const BW = rMeta.width! + 220, BH = rMeta.height! + 220;
  // Wooden desk: warm gradient + grain stripes.
  let grain = "";
  for (let i = 0; i < 60; i++) grain += `<rect x="0" y="${i * (BH / 60)}" width="${BW}" height="${2 + (i % 4)}" fill="#5a3a1e" opacity="${0.08 + (i % 5) * 0.03}"/>`;
  const desk = `<svg xmlns="http://www.w3.org/2000/svg" width="${BW}" height="${BH}">
    <defs><linearGradient id="w" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#a0703f"/><stop offset="1" stop-color="#6b4423"/></linearGradient></defs>
    <rect width="${BW}" height="${BH}" fill="url(#w)"/>${grain}</svg>`;
  const shadowSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${BW}" height="${BH}">
    <defs><linearGradient id="s" x1="0" y1="0" x2="1" y2="1"><stop offset="0.45" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.55"/></linearGradient></defs>
    <rect width="${BW}" height="${BH}" fill="url(#s)"/></svg>`;
  const composed = await sharp(Buffer.from(desk))
    .composite([
      { input: rotated, left: 110, top: 110 },
      { input: Buffer.from(shadowSvg), left: 0, top: 0 },
    ])
    .png()
    .toBuffer();
  await sharp(composed)
    .resize({ width: 1100 })
    .blur(0.7)
    .jpeg({ quality: 68 })
    .toFile(path.join(OUT, "shree-ganesh-ratecard-whatsapp.jpg"));
}

// ---------------------------------------------------------------- V5 Hooghly .txt (call + WhatsApp export)
function hooghly() {
  const usd = Object.entries(HOOGHLY_USD)
    .map(([n, v]) => `[22/12/26, 4:1${Number(n) - 24} PM] Hooghly Packaging: CA-COR-0${n} ${short(`CA-COR-0${n}`)} - USD ${v} per 1000 boxes`)
    .join("\n");
  const txt = `CALL TRANSCRIPT (auto-transcribed, lightly cleaned)
Call: Company A category buyer  <->  Hooghly Packaging Co., Bandel
Date: 22-Dec-2026, 11:05 AM IST · Duration 4m 12s · Ref RFX-CA-2027-Q1-COR

[00:04] Buyer: Good morning Mukherjee-da, calling about the Q1 corrugated RFQ. We sent it on email last week.
[00:11] Mr. Mukherjee (GM Sales, Hooghly): Yes yes, got it, but you know email I don't check much. Tell me directly.
[00:20] Buyer: Thirty items, East Hub, both plants. Rusk cartons now need BF-22 after the monsoon breakage.
[00:31] Mr. Mukherjee: BF-22 for rusk no problem, we will do virgin liner. Board has gone up though.
[01:12] Mr. Mukherjee: See, I'll keep it simple. Rs 42 per kg for the 5-ply, Rs 38 per kg for the 3-ply. Same box weights as your engineering sheet.
[01:29] Buyer: Delivered?
[01:33] Mr. Mukherjee: Freight extra beyond 40 km from our Bandel godown. Your plants are more than that, so freight will come.
[01:41] Buyer: How much freight per box?
[01:45] Mr. Mukherjee: Depends on truck loading, I will confirm. Same as what others charge.
[02:41] Buyer: And the die-cut display trays, the cake slice ones?
[02:46] Mr. Mukherjee: Display trays rest same as last year. No change.
[03:05] Buyer: Export cartons and the cookie, wafer, bhujia ones?
[03:10] Mr. Mukherjee: Those I'll send on WhatsApp, our export desk prices in dollars.
[03:58] Mr. Mukherjee: Payment 45 days as usual. Okay? Send PO soon, festive season is coming.
[04:12] — call ends —

----------------------------------------------------------------------
WhatsApp Chat with Hooghly Packaging (export)
[22/12/26, 4:08 PM] Hooghly Packaging: Namaskar. Export desk rates as discussed:
${usd}
[22/12/26, 4:15 PM] Hooghly Packaging: Freight extra as per call. Rates valid Q1.
[22/12/26, 4:16 PM] Company A Buyer: Thanks, noted 👍
`;
  fs.writeFileSync(path.join(OUT, "hooghly-call-and-whatsapp.txt"), txt, "utf8");
}

async function main() {
  bengal();
  await eastern();
  await surya();
  await ganesh();
  hooghly();
  for (const f of fs.readdirSync(OUT)) console.log(`${f.padEnd(40)} ${fs.statSync(path.join(OUT, f)).size.toLocaleString()} bytes`);
}
main();

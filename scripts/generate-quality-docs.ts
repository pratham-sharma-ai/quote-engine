// Generates the questionnaire replies and attached certificates (all synthetic) in public/sample-quotes/.
// Run: npm run generate-quality-docs
import fs from "node:fs";
import path from "node:path";
import * as XLSX from "xlsx";
import PDFDocument from "pdfkit";
import { Document, Packer, Paragraph, TextRun } from "docx";

const OUT = path.join(process.cwd(), "public", "sample-quotes");
const at = (f: string) => path.join(OUT, f);

function pdf(file: string, title: string, sub: string, body: string[]): Promise<void> {
  return new Promise((resolve) => {
    const d = new PDFDocument({ size: "A4", margin: 56 });
    const s = fs.createWriteStream(at(file));
    d.pipe(s);
    d.font("Helvetica-Bold").fontSize(17).text(title);
    d.font("Helvetica").fontSize(9).fill("#666").text(sub).moveDown(1.5).fill("#111").fontSize(11);
    for (const p of body) d.text(p, { lineGap: 3 }).moveDown(0.7);
    d.moveDown(2).fontSize(8).fill("#888").text("Synthetic sample document for a product demo. Not a real certificate.");
    d.end();
    s.on("finish", () => resolve());
  });
}
const ink = (file: string, vendor: string, no: string, from: string, to: string) =>
  pdf(file, "Food-Contact Ink Compliance Certificate", `Certificate no. ${no} · Sample Testing House (fictional)`, [
    `Issued to: ${vendor}`, "Scope: water-based flexographic inks printed on corrugated cartons, indirect food contact (FSSAI packaging regulations).",
    "Result: migration limits met. Complies.", `Valid from ${from} to ${to}.`,
  ]);
const lab = (file: string, vendor: string, lab: string, date: string, rows: string[]) =>
  pdf(file, "Corrugated Board Test Report", `${lab} · Report date ${date}`, [`Sample submitted by: ${vendor}`, ...rows]);

async function main() {
  // Bengal: their own Excel, own order, own words.
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([
    ["Bengal Corrugators — vendor information sheet"], [],
    ["Topic", "Our reply"],
    ["Transport", "8 own trucks. Gate delivery to both Howrah plants inside 48 hours."],
    ["On time in full, last 4 quarters", "97%. Can take +25% in festive months with a third shift."],
    ["Statutory papers", "GSTIN active, PAN on file, WB Pollution Control consent valid till Sep 2028"],
    ["Inks", "Water based flexo, food grade. FSSAI indirect contact certificate attached"],
    ["Testing", "Own lab: BF, ECT, Cobb. Latest report attached"],
    ["Monsoon liner", "Yes, Cobb 32 on virgin top liner"],
    ["Die cutting", "Flatbed die cutter in house, used for display trays today"],
    ["Credit", "45 days, rates locked for the quarter"],
  ]);
  ws["!cols"] = [{ wch: 34 }, { wch: 80 }];
  XLSX.utils.book_append_sheet(wb, ws, "Info");
  XLSX.writeFile(wb, at("bengal-questionnaire.xlsx"));
  await ink("bengal-ink-certificate.pdf", "Bengal Corrugators Pvt. Ltd.", "INK-BC-2291", "01 Aug 2026", "31 Jul 2028");
  await lab("bengal-lab-report.pdf", "Bengal Corrugators Pvt. Ltd.", "Bengal Corrugators in-house laboratory", "02 Dec 2026", ["Sample: 5-ply Rusk master carton", "Burst factor (BF): 22.6", "Edge crush (ECT): 7.9 kN/m", "Cobb, 30 min: 32 gsm"]);

  // Eastern: says yes to the monsoon board, but its own lab report shows BF 18.
  await pdf("eastern-questionnaire.pdf", "Response to Supplier Questionnaire", "Eastern Packwell Industries · 21 December 2026", [
    "1. Statutory: GSTIN and PAN active. Pollution Control consent (West Bengal) valid to March 2028.",
    "2. Inks: water-based, food-grade. Compliance certificate enclosed.",
    "3. Laboratory: NABL-accredited laboratory on site. Test report enclosed.",
    "4. Monsoon moisture barrier: Yes, our heavy-duty board is suitable for monsoon transit. Please see enclosed test report.",
    "5. Die-cutting: in-house flatbed die-cutter, available for the display trays.",
    "6. Capacity: 94% on time in full over the last four quarters. Festive surge of 20% can be supported.",
    "7. Transport: 6 own trucks, 48-hour gate delivery to both Howrah plants.",
    "8. Credit: 45 days. Prices firm for the quarter.",
  ]);
  await ink("eastern-ink-certificate.pdf", "Eastern Packwell Industries", "INK-EP-1874", "15 Oct 2026", "14 Oct 2027");
  await lab("eastern-lab-report.pdf", "Eastern Packwell Industries", "Eastern Packwell laboratory (NABL accredited)", "11 Dec 2026", ["Sample: 5-ply heavy-duty Rusk master carton", "Burst factor (BF): 18.3", "Edge crush (ECT): 6.4 kN/m", "Cobb, 30 min: 41 gsm"]);

  // Surya: answers in letter form, one honest no.
  const paras = [
    "Surya Kraft & Cartons, Jamshedpur", "Subject: Your quality questionnaire", "Dear Sir,",
    "Our GSTIN and PAN are active and our Jharkhand Pollution Control consent runs to June 2028. We print only with water-based food-grade inks and enclose the certificate.",
    "We test burst, edge crush and Cobb in our own laboratory and enclose a report from this month. For monsoon supplies we use a virgin top liner with Cobb of about 34.",
    "We must be frank that we do not own a flatbed die-cutter, so the three cake slice display trays are not possible for us at present.",
    "Our on-time-in-full record is 96 percent over four quarters, and we can support 25 percent extra in the festive season. Deliveries to Howrah are by a contracted 3PL, normally within 72 hours of schedule.",
    "We are comfortable with 60 days credit and will hold rates for the quarter.", "Yours faithfully, Marketing Department",
  ];
  const doc = new Document({ sections: [{ children: paras.map((t) => new Paragraph({ spacing: { after: 200 }, children: [new TextRun({ text: t, size: 22 })] })) }] });
  fs.writeFileSync(at("surya-questionnaire.docx"), await Packer.toBuffer(doc));
  await ink("surya-ink-certificate.pdf", "Surya Kraft & Cartons", "INK-SK-0932", "01 Jun 2026", "31 May 2028");
  await lab("surya-lab-report.pdf", "Surya Kraft & Cartons", "Surya Kraft in-house laboratory", "08 Dec 2026", ["Sample: 5-ply Rusk master carton", "Burst factor (BF): 22.1", "Edge crush (ECT): 7.4 kN/m", "Cobb, 30 min: 34 gsm"]);

  // Ganesh: WhatsApp, nothing attached.
  fs.writeFileSync(at("ganesh-questionnaire-whatsapp.txt"), `[21/12/26, 7:42 pm] Buyer: Ganesh ji, 8 quality questions bheje the, please reply 🙏
[21/12/26, 8:15 pm] Ganesh da: GST PAN ok hai, pollution consent bhi hai 2027 end tak
[21/12/26, 8:16 pm] Ganesh da: ink food grade certificate abhi nahi hai sir, apply kiya hai, next month aa jayega
[21/12/26, 8:17 pm] Ganesh da: lab nahi hai apna, test report nahi hai
[21/12/26, 8:19 pm] Ganesh da: monsoon ke liye achha kagaz lagate hai, number pata nahi
[21/12/26, 8:20 pm] Ganesh da: die cutting bahar se karwate hai
[21/12/26, 8:22 pm] Ganesh da: time pe 88 percent. festive me thoda extra ho jayega
[21/12/26, 8:23 pm] Ganesh da: local tempo hai, aap gaadi bhejo to better
[21/12/26, 8:24 pm] Ganesh da: payment cash ya 15 din max
`, "utf8");

  // Hooghly: short email, and an ink certificate that runs out the day before the quarter starts.
  fs.writeFileSync(at("hooghly-questionnaire-email.txt"), `From: GM Sales, Hooghly Packaging Co.
To: Category Buyer, Company A
Date: 22 Dec 2026
Subject: Re: quality questions

Sir,
All papers in order: GSTIN, PAN, pollution consent till Dec 2027.
Ink is water based food grade, certificate attached. Lab is our own, BF ECT Cobb all done, report attached.
Monsoon liner yes, we supplied the same to you last quarter. Die cutter flatbed is in house.
On time in full 95%, festive +25% no problem.
Delivery is ex works Bandel, about 65 km from you. We can arrange a truck, freight extra beyond 40 km.
45 days credit is fine, rates valid for the quarter.
Regards
`, "utf8");
  await ink("hooghly-ink-certificate.pdf", "Hooghly Packaging Co.", "INK-HP-1450", "01 Apr 2025", "31 Mar 2027");
  await lab("hooghly-lab-report.pdf", "Hooghly Packaging Co.", "Hooghly Packaging in-house laboratory", "05 Dec 2026", ["Sample: 5-ply Rusk master carton", "Burst factor (BF): 22.3", "Edge crush (ECT): 7.7 kN/m", "Cobb, 30 min: 33 gsm"]);
  console.log("Wrote questionnaire replies and certificates for 5 vendors.");
}
main();

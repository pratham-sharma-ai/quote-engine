// Turns the made-up Company A into ordinary files a buyer would have. The engine reads them like anyone's files.
import fs from "node:fs";
import * as XLSX from "xlsx";
import { KG_DOCUMENTS, SKUS, VENDORS } from "../src/data/company-seed";
const out = "public/sample-company";
const book = (file: string, sheet: string, rows: unknown[][]) => { const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), sheet); fs.writeFileSync(`${out}/${file}`, XLSX.write(wb, { type: "buffer", bookType: "xlsx" })); };
book("carton-list.xlsx", "Cartons", [["Code", "Carton", "Box type", "Size mm", "Ply", "Paper GSM", "Board BF", "Box weight kg", "Plant", "Boxes per quarter", "Last PO rate Rs"], ...SKUS.map((s) => [s.sku_id, s.product_name, s.box_type, s.dimensions_mm, s.ply, s.gsm_spec, s.required_bf, s.weight_kg, s.plant, s.quarterly_qty, s.q4_baseline_inr])]);
book("vendor-list.xlsx", "Vendors", [["Vendor", "City", "Distance km", "How they like to be reached", "Last quarter"], ...VENDORS.map((v) => [v.vendor_name, v.city, v.distance_km, v.channel_label, { QUOTED: "Quoted", NO_RESPONSE: "Did not reply to email", NOT_INVITED_NO_EMAIL: "Not invited, has no email" }[v.q4_participation]])]);
fs.writeFileSync(`${out}/buying-policy.txt`, `COMPANY A: PACKAGING BUYING POLICY (made-up company)

1. Board: Rusk cartons and the Cake Slice master carton need board BF 22 or higher, virgin top liner, Cobb 35 gsm or less in 30 minutes (May to October). ${KG_DOCUMENTS[2].excerpt.includes("4.2%") ? "Last monsoon weaker BF 18 cartons had 4.2% crush damage." : ""}
2. Cake Slice 40g display trays must be die-cut in the vendor's own plant, creasing within 1 mm.
3. Ink must be food-grade and water-based, with a valid certificate for the full supply period.
4. Vendors need active GSTIN, PAN and pollution consent, and board test reports (BF, ECT, Cobb).
5. On-time delivery 95% or better. Delivery to both plants within 48 hours. Festive volumes can rise 25%.
6. Prices are compared delivered to the plant gate, before GST.
7. If a vendor says freight is extra and gives no figure, assume Rs 0.90 a box up to 40 km and Rs 1.80 beyond, and check with them.
8. Dollar quotes are converted at Rs 86.40.
9. No vendor may get more than 55% of the spend. Vendors need a quality score of 75 or more.
10. Credit is 45 days as standard, 60 days preferred. Prices are fixed for the quarter.
11. Orders above Rs 3 crore need a note to the CFO.
`);

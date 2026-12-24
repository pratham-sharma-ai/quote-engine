// Everything the demo is built on, in one place: our own records and the files each vendor sent.
import fs from "node:fs/promises";
import path from "node:path";
import Link from "next/link";
import mammoth from "mammoth";
import * as XLSX from "xlsx";
import { HISTORICAL_EVENTS, HISTORICAL_EVENT_VENDORS, HISTORICAL_QUOTES, KG_DOCUMENTS, KG_RULES, QUESTIONNAIRE, QUESTION_RULES, SKUS, VENDORS, VENDOR_BY_ID } from "@/data/company-seed";
import { VENDOR_FILES, fileUrl } from "@/data/vendor-files";
import { lakh, rate, shortItem } from "@/lib/format";

export const metadata = { title: "Seed data" };

const OURS = [
  { id: "items", title: "Items to buy", note: `${SKUS.length} cartons` },
  { id: "history", title: "Last quarter", note: "Who quoted, who won" },
  { id: "questions", title: "Questionnaire", note: `${QUESTIONNAIRE.length} questions` },
  { id: "papers", title: "Company papers", note: `${KG_DOCUMENTS.length} documents` },
  { id: "rules", title: "Buying rules", note: `${KG_RULES.length} rules` },
];
const TRAPS: Record<string, string[]> = {
  "VND-BENGAL": ["12 prices are per 100 boxes, 18 are per box"],
  "VND-EASTERN": ["Looks cheapest, but 5 Rusk boxes use weaker board than we asked for", "Footnotes hide a plate fee, a Plant 2 charge and a 3.5% rebate with a condition", "Says its board is monsoon-proof; its own lab report says it is not"],
  "VND-SURYA": ["Prices are buried in paragraphs", "Skipped 3 items: it has no die-cutter"],
  "VND-GANESH": ["Tilted photo with 2 smudged prices", "Skipped 7 items", "4 prices are per bundle of 25, and freight is extra", "No certificates"],
  "VND-HOOGHLY": ["Prices by phone: 23 per kg, 4 in dollars, 3 \u201csame as last year\u201d", "Ink certificate ends the day before the quarter starts"],
};

const Table = ({ head, rows, right = [] }: { head: string[]; rows: (string | number)[][]; right?: number[] }) => (
  <table className="w-full text-[15px]">
    <thead className="sticky top-0 bg-white"><tr>{head.map((h, i) => <th key={h} className={`border-b border-slate-900 px-3 py-2 font-normal text-slate-500 ${right.includes(i) ? "text-right" : "text-left"}`}>{h}</th>)}</tr></thead>
    <tbody>{rows.map((r, k) => <tr key={k} className="border-b border-slate-100 align-top">{r.map((c, i) => <td key={i} className={`px-3 py-2 ${right.includes(i) ? "whitespace-nowrap text-right tabular-nums" : ""}`}>{c}</td>)}</tr>)}</tbody>
  </table>
);

async function FileView({ file, label }: { file: string; label: string }) {
  const url = fileUrl(file), ext = file.split(".").pop()!;
  const read = () => fs.readFile(path.join(process.cwd(), "public", "sample-quotes", file));
  let body;
  // eslint-disable-next-line @next/next/no-img-element
  if (ext === "jpg") body = <img src={url} alt={label} className="mx-auto max-h-[760px]" />;
  else if (ext === "pdf") body = <iframe src={`${url}#toolbar=0&navpanes=0`} title={label} className="h-[640px] w-full" />;
  else if (ext === "txt") body = <pre className="whitespace-pre-wrap p-5 font-sans text-[15px] leading-relaxed">{(await read()).toString("utf8")}</pre>;
  else if (ext === "docx") body = <div className="space-y-3 p-5 text-[15px] leading-relaxed [&_td]:border [&_td]:border-slate-200 [&_td]:p-2" dangerouslySetInnerHTML={{ __html: (await mammoth.convertToHtml({ buffer: await read() })).value }} />;
  else {
    const wb = XLSX.read(await read());
    body = <div className="space-y-6 overflow-x-auto p-5">{wb.SheetNames.map((n) => (
      <div key={n}><p className="mb-2 text-sm text-slate-500">Sheet: {n}</p>
        <table className="text-sm"><tbody>{XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[n], { header: 1, defval: "" }).map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className="border border-slate-200 px-2 py-1">{String(c)}</td>)}</tr>)}</tbody></table></div>
    ))}</div>;
  }
  return (
    <section>
      <div className="mb-2 flex justify-between"><h2 className="font-semibold">{label}</h2><a href={url} target="_blank" className="text-sm text-slate-500 underline underline-offset-4">{file}</a></div>
      <div className="overflow-hidden rounded-lg border border-slate-200">{body}</div>
    </section>
  );
}

function Ours({ id }: { id: string }) {
  if (id === "history") {
    const price = (sku: string, v: string) => HISTORICAL_QUOTES.find((q) => q.sku_id === sku && q.vendor_id === v)!;
    const said = { QUOTED: "Quoted", NO_RESPONSE: "Did not reply", NOT_INVITED_NO_EMAIL: "Not invited, no email" };
    return <div className="space-y-10">
      <p className="text-lg text-slate-600">We spent {lakh(HISTORICAL_EVENTS[0].total_awarded_inr)}. We asked by email only, and 2 of 5 vendors quoted.</p>
      <Table head={["Vendor", "What happened", "Items won"]} right={[2]} rows={HISTORICAL_EVENT_VENDORS.map((v) => [VENDOR_BY_ID.get(v.vendor_id)!.vendor_name, said[v.participation_status as keyof typeof said], v.lines_won])} />
      <Table head={["Item", "Bengal", "Hooghly", "Winner"]} right={[1, 2]} rows={SKUS.map((s) => { const b = price(s.sku_id, "VND-BENGAL"), h = price(s.sku_id, "VND-HOOGHLY"); return [shortItem(s.product_name), rate(b.landed_inr), rate(h.landed_inr), b.won_line ? "Bengal" : "Hooghly"]; })} />
    </div>;
  }
  if (id === "questions") return <Table head={["Question", "What counts as a yes", "Points", "Must pass"]} right={[2]} rows={QUESTIONNAIRE.map((q) => [q.question, QUESTION_RULES[q.q_id], q.weight, q.is_knockout ? "Yes" : ""])} />;
  if (id === "papers") return <Table head={["Document", "What it says"]} rows={KG_DOCUMENTS.map((d) => [d.title, d.excerpt])} />;
  if (id === "rules") return <Table head={["Rule", "What it says"]} rows={KG_RULES.map((r) => [r.category, r.summary])} />;
  return <Table head={["Code", "Item", "Size (mm)", "Board", "Plant", "Boxes", "Last price", "Last spend"]} right={[5, 6, 7]} rows={SKUS.map((s) => [s.sku_id, s.product_name, s.dimensions_mm, `${s.ply}-ply BF-${s.required_bf}${s.q4_spec_bf !== s.required_bf ? ` (was ${s.q4_spec_bf})` : ""}`, s.plant.slice(0, 7), s.quarterly_qty.toLocaleString("en-IN"), rate(s.q4_baseline_inr), lakh(s.est_qtr_spend_inr)])} />;
}

export default async function SeedData({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const p = (await searchParams).p ?? "items";
  const vendor = VENDOR_BY_ID.get(p);
  const files = vendor && VENDOR_FILES[p];
  const item = (id: string, title: string, note: string) => (
    <Link key={id} href={`/data?p=${id}`} className={`block rounded-lg px-3 py-2 ${p === id ? "bg-slate-900 text-white" : "hover:bg-slate-100"}`}><span className="block">{title}</span><span className={`block text-sm ${p === id ? "text-slate-300" : "text-slate-500"}`}>{note}</span></Link>
  );
  return (
    <div className="flex h-screen bg-white text-slate-900">
      <nav className="w-64 shrink-0 overflow-y-auto border-r border-slate-200 p-4">
        <p className="mb-2 px-3 text-sm text-slate-500">What our company has</p>{OURS.map((o) => item(o.id, o.title, o.note))}
        <p className="mb-2 mt-6 px-3 text-sm text-slate-500">What vendors sent</p>{VENDORS.map((v) => item(v.vendor_id, v.short_name, `${2 + VENDOR_FILES[v.vendor_id].docs.length} files`))}
        <p className="mt-6 px-3 text-sm text-slate-500">All of this is made up for the demo.</p>
      </nav>
      <main className="min-w-0 flex-1 overflow-y-auto px-10 pb-16">
        <h1 className="py-6 text-2xl font-semibold tracking-tight">{vendor?.vendor_name ?? (OURS.find((o) => o.id === p) ?? OURS[0]).title}</h1>
        {vendor && files ? (
          <div className="max-w-5xl space-y-8">
            <div className="rounded-lg bg-amber-50 p-5"><p className="font-semibold">Problems we planted</p><ul className="mt-1 list-disc pl-5">{TRAPS[p].map((t) => <li key={t}>{t}</li>)}</ul></div>
            <FileView file={vendor.sample_file!} label="Quote" />
            <FileView file={files.questionnaire} label="Questionnaire reply" />
            {files.docs.map((d) => <FileView key={d.file} {...d} />)}
          </div>
        ) : <Ours id={p} />}
      </main>
    </div>
  );
}

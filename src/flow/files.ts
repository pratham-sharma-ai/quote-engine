// Server only. Opens a file and returns its text, line by line. No AI.
import fs from "node:fs/promises";
import path from "node:path";
import mammoth from "mammoth";
import * as XLSX from "xlsx";
import { extractText, getDocumentProxy } from "unpdf";

const plain = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/[ \t]+/g, " ").trim();
async function word(abs: string) {
  const html = (await mammoth.convertToHtml({ path: abs }, { convertImage: mammoth.images.imgElement(async () => ({ src: "" })) })).value;
  const body = html.replace(/<tr[^>]*>([\s\S]*?)<\/tr>/g, (_, r: string) => `\n${[...r.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map((c) => plain(c[1].replace(/<\/p>/g, " "))).join(" | ")}\n`).replace(/<br\s*\/?>|<\/(p|h\d|li|table)>/g, "\n");
  const zip = XLSX.CFB.read(await fs.readFile(abs), { type: "buffer" }); // headers and footers are not part of the body
  const edges = (zip.FullPaths as string[]).flatMap((p, i) => (/word\/(header|footer)\d*\.xml$/.test(p) ? [plain(Buffer.from(zip.FileIndex[i].content as Uint8Array).toString("utf8").replace(/<\/w:p>/g, "\n"))] : []));
  return [...body.split("\n").map(plain), ...edges.filter(Boolean).map((e: string) => `[page header or footer] ${e}`)].join("\n");
}
function sheets(buf: Buffer) {
  const wb = XLSX.read(buf);
  return wb.SheetNames.map((n, i) => {
    const ws = wb.Sheets[n], rows = XLSX.utils.sheet_to_json<string[]>(ws, { header: 1, raw: false, defval: "" }).map((r) => r.map((c) => String(c).replace(/\s+/g, " ").trim()).join(" | ").replace(/( \| )+$/, ""));
    const comments = Object.entries(ws).flatMap(([a, c]) => (c && typeof c === "object" && Array.isArray((c as XLSX.CellObject).c) ? (c as XLSX.CellObject).c!.map((x) => `[comment on cell ${a}] ${x.t}`) : []));
    return [`Sheet: ${n}${wb.Workbook?.Sheets?.[i]?.Hidden ? " (hidden)" : ""}`, ...rows, ...comments].join("\n");
  }).join("\n");
}
export async function openFile(abs: string): Promise<{ text: string[]; photo: boolean }> {
  const ext = path.extname(abs).toLowerCase(); let t = "";
  if (/^\.(jpe?g|png|webp)$/.test(ext)) return { text: [], photo: true };
  if (ext === ".pdf") t = (await extractText(await getDocumentProxy(new Uint8Array(await fs.readFile(abs))), { mergePages: false })).text.join("\n");
  else if (/^\.(xlsx|xls|csv)$/.test(ext)) t = sheets(await fs.readFile(abs));
  else if (ext === ".docx") t = await word(abs);
  else t = await fs.readFile(abs, "utf8");
  const text = t.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  return { text, photo: ext === ".pdf" && text.join("").length < 40 }; // a scanned PDF is only a picture
}

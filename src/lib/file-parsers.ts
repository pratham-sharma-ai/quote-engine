// Server-only: turns a vendor file into either inline text or a path Claude reads itself.
import fs from "node:fs/promises";
import path from "node:path";
import * as XLSX from "xlsx";
import mammoth from "mammoth";

export type PreparedFile =
  | { kind: "text"; fileName: string; text: string }
  | { kind: "read"; fileName: string; absPath: string; dir: string };

const READ_EXT = new Set([".pdf", ".jpg", ".jpeg", ".png", ".webp", ".gif"]);

export async function prepareVendorFile(absPath: string): Promise<PreparedFile> {
  const ext = path.extname(absPath).toLowerCase();
  const fileName = path.basename(absPath);
  if (READ_EXT.has(ext)) return { kind: "read", fileName, absPath, dir: path.dirname(absPath) };
  if (ext === ".xlsx" || ext === ".xls" || ext === ".csv") {
    const wb = XLSX.read(await fs.readFile(absPath));
    const text = wb.SheetNames.map((n) => `=== Sheet: ${n} ===\n${XLSX.utils.sheet_to_csv(wb.Sheets[n], { blankrows: false })}`).join("\n\n");
    return { kind: "text", fileName, text };
  }
  if (ext === ".docx") {
    const { value } = await mammoth.extractRawText({ path: absPath });
    return { kind: "text", fileName, text: value };
  }
  return { kind: "text", fileName, text: await fs.readFile(absPath, "utf8") };
}

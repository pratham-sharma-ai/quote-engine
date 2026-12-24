import fs from "node:fs/promises";
import path from "node:path";
import { bad } from "@/lib/api-utils";
import { DIR, load } from "@/flow/store";
const TYPE: Record<string, string> = { ".pdf": "application/pdf", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" };
export async function GET(_: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params, ext = path.extname(name).toLowerCase(), type = TYPE[ext] ?? (/^\.(txt|eml|md|csv)$/.test(ext) ? "text/plain; charset=utf-8" : "application/octet-stream");
  if (!type || ![load().rfx, ...load().quotes].some((r) => r && (r.file === name || (/-cut-P\d+\.png$/.test(name) && name.startsWith(`${path.parse(r.file).name}-cut-`))))) return bad("File not found", 404);
  return new Response(new Uint8Array(await fs.readFile(path.join(DIR(), name))), { headers: { "content-type": type, "content-disposition": type === "application/octet-stream" ? "attachment" : "inline", "x-content-type-options": "nosniff" } });
}

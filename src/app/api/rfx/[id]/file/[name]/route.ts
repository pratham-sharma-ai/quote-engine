import fs from "node:fs/promises";
import path from "node:path";
import { fileDir, load } from "@/engine/store";
import { bad } from "@/lib/api-utils";
const TYPE: Record<string, string> = { ".pdf": "application/pdf", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".txt": "text/plain; charset=utf-8", ".csv": "text/plain; charset=utf-8", ".md": "text/plain; charset=utf-8", ".eml": "text/plain; charset=utf-8" };
export async function GET(_: Request, { params }: { params: Promise<{ id: string; name: string }> }) {
  const { id, name } = await params, ev = load(id);
  const known = ev && [...ev.library, ...Object.values(ev.replies).flatMap((r) => r.files)].find((f) => f.name === name);
  if (!known) return bad("File not found", 404);
  const type = TYPE[path.extname(name).toLowerCase()];
  return new Response(new Uint8Array(await fs.readFile(path.join(fileDir(id), name))), { headers: { "content-type": type ?? "application/octet-stream", "content-disposition": `${type ? "inline" : "attachment"}; filename="${name}"`, "x-content-type-options": "nosniff" } });
}

import fs from "node:fs/promises";
import path from "node:path";
import { bad } from "@/lib/api-utils";
import { DIR, load } from "@/pipeline/state";
const TYPE: Record<string, string> = { ".pdf": "application/pdf", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" };
export async function GET(_: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params, type = TYPE[path.extname(name).toLowerCase()];
  if (!type || !load().runs.some((r) => r.file === name || (/-cut-L\d+\.png$/.test(name) && name.startsWith(`${path.parse(r.file).name}-cut-`)))) return bad("File not found", 404);
  return new Response(new Uint8Array(await fs.readFile(path.join(DIR(), name))), { headers: { "content-type": type, "content-disposition": "inline", "x-content-type-options": "nosniff" } });
}

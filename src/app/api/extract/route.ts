import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { VENDOR_BY_ID } from "@/data/company-seed";
import { VENDOR_FILES } from "@/data/vendor-files";
import { runExtraction, runQuality } from "@/lib/ai/tasks";
import { bad, snapshotGuard } from "@/lib/api-utils";
import { toRawLines } from "@/lib/extraction-map";
import { prepareVendorFile } from "@/lib/file-parsers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED = new Set([".pdf", ".jpg", ".jpeg", ".png", ".webp", ".xlsx", ".xls", ".csv", ".docx", ".txt", ".eml", ".md"]);

export async function POST(req: Request) {
  const blocked = snapshotGuard();
  if (blocked) return blocked;

  const type = req.headers.get("content-type") ?? "";
  // A) One of the five sample vendor files.
  if (type.includes("application/json")) {
    const body = (await req.json().catch(() => null)) as { vendorId?: string } | null;
    const v = body?.vendorId ? VENDOR_BY_ID.get(body.vendorId) : undefined;
    if (!v) return bad("Unknown vendorId");
    const at = (f: string) => path.join(process.cwd(), "public", "sample-quotes", f);
    const sent = VENDOR_FILES[v.vendor_id];
    // The quote, and the questionnaire with its certificates, are read side by side.
    const [r, quality] = await Promise.all([
      prepareVendorFile(at(v.sample_file)).then((f) => runExtraction(v.vendor_id, f)),
      Promise.all([sent.questionnaire, ...sent.docs.map((d) => d.file)].map((f) => prepareVendorFile(at(f)))).then((fs) => runQuality(v.vendor_id, fs)),
    ]);
    if (r.ok && !quality.ok) return NextResponse.json({ ok: false, error: `Questionnaire: ${quality.error}`, model: quality.model, durationMs: quality.durationMs, at: quality.at }, { status: 502 });
    return NextResponse.json(
      { ...r, quality: quality.data, vendorId: v.vendor_id, rawLines: r.data ? toRawLines(v.vendor_id, r.data) : undefined, extraction_mode: "live_claude" },
      { status: r.ok ? 200 : 502 },
    );
  }

  // B) Sandbox: any uploaded file or pasted text. Never touches the 5-vendor matrix.
  const form = await req.formData().catch(() => null);
  if (!form) return bad("Send JSON {vendorId} or multipart form data");
  const upload = form.get("file");
  const pasted = form.get("text");
  const vendorName = String(form.get("vendorName") ?? "Live upload");
  const dir = path.join(os.tmpdir(), "rfx-sandbox", randomUUID());
  await fs.mkdir(dir, { recursive: true });
  try {
    let absPath: string;
    if (upload instanceof File && upload.size > 0) {
      const ext = path.extname(upload.name).toLowerCase();
      if (!ALLOWED.has(ext)) return bad(`Unsupported file type ${ext}`);
      if (upload.size > 15 * 1024 * 1024) return bad("File too large (15 MB max)");
      absPath = path.join(dir, `upload${ext}`);
      await fs.writeFile(absPath, Buffer.from(await upload.arrayBuffer()));
    } else if (typeof pasted === "string" && pasted.trim()) {
      absPath = path.join(dir, "pasted.txt");
      await fs.writeFile(absPath, pasted, "utf8");
    } else {
      return bad("Provide a file or pasted text");
    }
    const file = await prepareVendorFile(absPath);
    const r = await runExtraction("SANDBOX", file, vendorName);
    return NextResponse.json(
      { ...r, vendorId: "SANDBOX", rawLines: r.data ? toRawLines("SANDBOX", r.data) : undefined, extraction_mode: "live_claude" },
      { status: r.ok ? 200 : 502 },
    );
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

// Server only. Copies the finished run, repeats what this visitor did, answers, and throws the copy away.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ROOT, visitor } from "./db";
import type { Act } from "./online";

export async function visit<T>(acts: Act[], act: (a: Act) => Promise<void>, then: () => Promise<T>): Promise<T> {
  if (!Array.isArray(acts) || acts.length > 200) throw new Error("Too many changes. Start again.");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rfx-"));
  try {
    for (const f of ["state.json", "rfx.sqlite"]) fs.copyFileSync(path.join(ROOT(), f), path.join(dir, f));
    return await visitor.run(dir, async () => { for (const a of acts) await act(a); return then(); });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

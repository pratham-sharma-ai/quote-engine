// Server only.
import fs from "node:fs";
import path from "node:path";
import { DIR } from "@/pipeline/state";
import type { Checks, Rule } from "./types";
const FILE = () => path.join(path.dirname(DIR()), "checks.json");
export const rfxText = () => fs.readFileSync(path.join(process.cwd(), "public", "sample-company", "rfx.txt"), "utf8").replace(/\r/g, "");
export function loadChecks(): Checks { try { return JSON.parse(fs.readFileSync(FILE(), "utf8")); } catch { return { rfx: rfxText(), reading: null, error: null, skipped: [], rules: [], told: {} }; } }
/** Read, change and write in one go, so parallel arguments never overwrite each other. */
export function changeChecks(fn: (c: Checks) => void) { const c = loadChecks(); fn(c); const t = `${FILE()}.${process.hrtime.bigint()}.tmp`; fs.mkdirSync(path.dirname(t), { recursive: true }); fs.writeFileSync(t, JSON.stringify(c)); fs.renameSync(t, FILE()); return c; }
export const changeRule = (id: string, fn: (r: Rule) => void) => { changeChecks((c) => { const r = c.rules.find((x) => x.id === id); if (r) fn(r); }); };

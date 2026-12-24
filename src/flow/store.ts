// Server only. Everything that is not in the database: files, steps, your answers.
import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { ROOT, wipe } from "./db";
import type { Doc, State, Step } from "./types";

const FILE = () => path.join(ROOT(), "state.json");
export const DIR = () => path.join(ROOT(), "files");
export const id = () => randomBytes(4).toString("hex");
export const DEFAULTS = { max_share: 60, price_alert: 15, money_cost: 12 };
const empty = (): State => ({ rfx: null, quotes: [], checks: [], checking: null, answers: {}, settings: { ...DEFAULTS }, result: null, qa: [] });
export function load(): State { try { return JSON.parse(fs.readFileSync(FILE(), "utf8")); } catch { return empty(); } }
/** Read, change and write in one go, so files being read at the same time never overwrite each other. */
export function change(fn: (s: State) => void) { const s = load(); fn(s); fs.mkdirSync(ROOT(), { recursive: true }); const t = `${FILE()}.${id()}.tmp`; fs.writeFileSync(t, JSON.stringify(s)); fs.renameSync(t, FILE()); return s; }
export const changeDoc = (d: string, fn: (x: Doc) => void) => { change((s) => { const x = s.rfx?.id === d ? s.rfx : s.quotes.find((y) => y.id === d); if (x) fn(x); }); };
export function step(d: string, s: Omit<Step, "at">) {
  const at = Date.now() + Math.random(); changeDoc(d, (x) => { x.steps.push({ ...s, at }); });
  return (y: Partial<Step>) => changeDoc(d, (x) => { const z = x.steps.find((q) => q.at === at); if (z) Object.assign(z, { ms: Math.round(Date.now() - at) }, y); });
}
/** Old runs are kept in a dated folder, never deleted. */
export function reset() {
  if (fs.existsSync(FILE())) { const to = path.join(ROOT(), "..", `flow-old-${new Date().toISOString().replace(/[:.]/g, "-")}`); fs.cpSync(ROOT(), to, { recursive: true }); }
  wipe(); fs.rmSync(FILE(), { force: true }); fs.rmSync(DIR(), { recursive: true, force: true });
}
const OK = /\.(pdf|jpe?g|png|webp|xlsx|xls|csv|docx|txt|eml|md)$/i;
export function put(name: string, data: Buffer): Doc {
  if (!OK.test(name)) throw new Error(`${name}: we can read PDF, Excel, Word, photos and text.`);
  const d = id(), ext = path.extname(name).toLowerCase(), file = `${path.basename(name, path.extname(name)).replace(/[^\w.-]+/g, "-").slice(0, 50) || "file"}-${d}${ext}`;
  fs.mkdirSync(DIR(), { recursive: true }); fs.writeFileSync(path.join(DIR(), file), data);
  return { id: d, file, name, label: name.replace(/\.[^.]+$/, ""), photo: false, text: [], state: "reading", steps: [], at: Date.now(), rows: 0, agreed: 0, fixed: 0, open: [] };
}

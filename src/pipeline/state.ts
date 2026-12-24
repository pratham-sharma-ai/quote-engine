// Server only. One small JSON file plus the files people dropped in.
import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import samples from "@/data/sample-replies.json";
import type { Run, State } from "./types";

const ROOT = () => path.join(process.env.RFX_ROOT ?? process.cwd(), ".data", "engine"), FILE = () => path.join(ROOT(), "state.json");
export const DIR = () => path.join(ROOT(), "files");
export const LIST = "carton-list.xlsx";
export const id = () => randomBytes(4).toString("hex");
export const newRun = (file: string, label: string): Run => ({ id: id(), file, label, vendor: "", photo: /\.(jpe?g|png|webp)$/i.test(file), text: [], steps: { read: { state: "wait" }, prove: { state: "wait" }, match: { state: "wait" } }, error: null, lines: [], charges: [], notes: [], fixes: {} });

function first(): State {
  fs.mkdirSync(DIR(), { recursive: true });
  const pub = path.join(process.cwd(), "public");
  fs.copyFileSync(path.join(pub, "sample-company", LIST), path.join(DIR(), LIST));
  const runs = Object.entries(samples).map(([name, files]) => { fs.copyFileSync(path.join(pub, "sample-quotes", files[0]), path.join(DIR(), files[0])); return newRun(files[0], name); });
  return { currency: "INR", list_name: LIST, list_busy: null, list_error: null, items: [], fx: {}, learned: [], runs };
}
const write = (s: State) => { const t = `${FILE()}.${id()}.tmp`; fs.writeFileSync(t, JSON.stringify(s)); fs.renameSync(t, FILE()); };
export function load(): State {
  if (!fs.existsSync(FILE())) { const s = first(); write(s); return s; }
  return JSON.parse(fs.readFileSync(FILE(), "utf8"));
}
/** Read, change and write in one go, so two files being read at once never overwrite each other. */
export function change(fn: (s: State) => void) { const s = load(); fn(s); write(s); return s; }
export const changeRun = (rid: string, fn: (r: Run, s: State) => void) => change((s) => { const r = s.runs.find((x) => x.id === rid); if (r) fn(r, s); });
export function reset() { fs.rmSync(FILE(), { force: true }); }
const OK = /\.(pdf|jpe?g|png|webp|xlsx|xls|csv|docx|txt|eml|md)$/i;
export function put(name: string, data: Buffer | string) {
  if (!OK.test(name)) throw new Error("We can read Excel, Word, PDF, photos and text.");
  const ext = path.extname(name).toLowerCase(), file = `${path.basename(name, path.extname(name)).replace(/[^\w.-]+/g, "-").slice(0, 50) || "file"}-${id()}${ext}`;
  fs.mkdirSync(DIR(), { recursive: true }); fs.writeFileSync(path.join(DIR(), file), data);
  return file;
}

// Server only. One folder per RFx: event.json plus the real files people uploaded.
import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import type { Reply, RfxEvent, Vendor } from "./types";

const ROOT = () => path.join(process.env.RFX_ROOT ?? process.cwd(), ".data", "events");
export const newId = (n = 5) => randomBytes(n).toString("hex");
const safeId = (id: string) => { if (!/^[a-f0-9]{6,40}$/.test(id)) throw new Error("Bad id"); return id; };
export const eventDir = (id: string) => path.join(ROOT(), safeId(id));
export const fileDir = (id: string) => path.join(eventDir(id), "files");

export const blankReply = (): Reply => ({ sent_at: null, files: [], busy: null, error: null, read: null, follow_up: null });

export function createEvent(): RfxEvent {
  const id = newId();
  fs.mkdirSync(fileDir(id), { recursive: true });
  const ev: RfxEvent = {
    id, created_at: new Date().toISOString(), version: 1, library: [], chat: [], chat_busy: null, chat_error: null,
    rfx: { title: "", scope: "", supply_from: null, supply_to: null, reply_by: null, items: [], questions: [], terms: [], version: 1 },
    vendors: [], rules: { currency: "INR", fx: {}, max_share_pct: null, min_score: null, price_gap_pct: 15, notes: [] },
    replies: {}, decisions: {}, answers: [], ask_busy: null, ask_error: null, award: null,
  };
  save(ev);
  return ev;
}
function save(ev: RfxEvent) {
  const f = path.join(eventDir(ev.id), "event.json"), tmp = `${f}.${newId(3)}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(ev));
  fs.renameSync(tmp, f);
}
export function load(id: string): RfxEvent | null {
  try { return JSON.parse(fs.readFileSync(path.join(eventDir(id), "event.json"), "utf8")); } catch { return null; }
}
/** Read, change, write in one synchronous step, so parallel AI reads never overwrite each other. */
export function change(id: string, fn: (ev: RfxEvent) => void): RfxEvent {
  const ev = load(id);
  if (!ev) throw new Error("This RFx does not exist");
  fn(ev); ev.version++;
  save(ev);
  return ev;
}
export function listEvents() {
  try { return fs.readdirSync(ROOT()).flatMap((d) => { const e = /^[a-f0-9]+$/.test(d) ? load(d) : null; return e && e.chat.length ? [{ id: e.id, title: e.rfx.title || e.chat[0].text, at: e.created_at, items: e.rfx.items.length }] : []; }).sort((a, b) => b.at.localeCompare(a.at)); } catch { return []; }
}
export function byToken(token: string): { ev: RfxEvent; vendor: Vendor } | null {
  for (const { id } of listEvents()) { const ev = load(id)!, vendor = ev.vendors.find((v) => v.token === token); if (vendor) return { ev, vendor }; }
  return null;
}

const OK_EXT = new Set([".pdf", ".jpg", ".jpeg", ".png", ".webp", ".xlsx", ".xls", ".csv", ".docx", ".txt", ".eml", ".md"]);
export function putFile(id: string, name: string, data: Buffer | string) {
  const ext = path.extname(name).toLowerCase();
  if (!OK_EXT.has(ext)) throw new Error(`We cannot read ${ext || "this"} files. Use Excel, Word, PDF, a photo or text.`);
  const base = path.basename(name, path.extname(name)).replace(/[^\w.-]+/g, "-").slice(0, 60) || "file";
  let file = `${base}${ext}`;
  for (let i = 2; fs.existsSync(path.join(fileDir(id), file)); i++) file = `${base}-${i}${ext}`;
  fs.writeFileSync(path.join(fileDir(id), file), data);
  return { name: file, label: name, at: new Date().toISOString() };
}

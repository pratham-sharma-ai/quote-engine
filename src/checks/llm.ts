// Server only. Three companies' models behind one function. The outside ones run from an empty folder, read-only,
// through their own official command lines and your own sign-in. They see one small task and nothing else.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { z } from "zod";
import { callClaude } from "@/lib/claude-cli";
import type { Who } from "./types";

export type Model = Extract<Who, "Claude" | "Gemini" | "ChatGPT">;
const EMPTY = () => { const d = path.join(os.tmpdir(), "rfx-critic"); fs.mkdirSync(d, { recursive: true }); return d; };
const agy = () => process.env.AGY_BIN ?? path.join(os.homedir(), ".gemini", "bin", "agy.exe");
function codex() {
  if (process.env.CODEX_BIN) return process.env.CODEX_BIN;
  const dir = path.join(os.homedir(), ".vscode", "extensions");
  const ext = fs.readdirSync(dir).filter((d) => d.startsWith("openai.chatgpt-")).sort((a, b) => a.localeCompare(b, "en", { numeric: true })).at(-1);
  if (!ext) throw new Error("ChatGPT's command line was not found");
  return path.join(dir, ext, "bin", "windows-x86_64", "codex.exe");
}
function run(bin: string, args: string[], stdin: string, ms = 90_000): Promise<string> {
  return new Promise((ok, no) => {
    const c = spawn(bin, args, { cwd: EMPTY(), windowsHide: true }); let out = "", err = "", late = false;
    const t = setTimeout(() => { late = true; c.kill(); }, ms);
    c.stdout.setEncoding("utf8").on("data", (x) => (out += x)); c.stderr.setEncoding("utf8").on("data", (x) => (err += x));
    c.on("error", (e) => { clearTimeout(t); no(e); });
    c.on("close", (code) => { clearTimeout(t); if (late) no(new Error("No answer in time")); else if (code) no(new Error((err || out).trim().slice(-300) || `Stopped with code ${code}`)); else ok(out); });
    c.stdin.on("error", () => {}); c.stdin.end(stdin);
  });
}
const LIMIT: Record<Model, number> = { Claude: 5, Gemini: 4, ChatGPT: 4 }, busy: Record<string, number> = {}, queue: Record<string, (() => void)[]> = {};
async function slot<T>(m: Model, fn: () => Promise<T>) {
  if ((busy[m] ?? 0) >= LIMIT[m]) await new Promise<void>((r) => (queue[m] ??= []).push(r));
  busy[m] = (busy[m] ?? 0) + 1;
  try { return await fn(); } finally { busy[m]--; queue[m]?.shift()?.(); }
}
export const NAME: Record<Model, string> = { Claude: "Claude Opus", Gemini: "Gemini, through Antigravity", ChatGPT: "ChatGPT, through Codex" };

export async function askModel<S extends z.ZodType>(m: Model, prompt: string, schema: S, claude = "opus"): Promise<{ data: z.infer<S>; raw: string }> {
  const js = z.toJSONSchema(schema) as Record<string, unknown>; delete js.$schema;
  const task = `${prompt}\n\nUse no tools and no files. Reply only in the required format.`;
  return slot(m, async () => {
    let raw = "";
    if (m === "Claude") {
      const r = await callClaude<unknown>({ systemPrompt: "You do one small task exactly as asked.", prompt: task, jsonSchema: js, effort: "low", model: claude, timeoutMs: 120_000 });
      if (!r.ok) throw new Error(r.error ?? "No answer"); raw = JSON.stringify(r.data);
    } else if (m === "Gemini") {
      const o = JSON.parse(await run(agy(), ["-p", task, "--model", "gemini-4-neon-low", "--mode", "plan", "--sandbox", "--output-format", "json", "--json-schema", JSON.stringify(js)], ""));
      if (!o.structured_output) throw new Error(o.error ?? o.status ?? "No answer"); raw = JSON.stringify(o.structured_output);
    } else {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`, s = path.join(os.tmpdir(), `rfx-${id}.json`), out = path.join(os.tmpdir(), `rfx-${id}.out`);
      fs.writeFileSync(s, JSON.stringify(js));
      try { await run(codex(), ["exec", "-s", "read-only", "--ephemeral", "--skip-git-repo-check", "--ignore-user-config", "--output-schema", s, "-o", out, "-"], task); raw = fs.readFileSync(out, "utf8"); }
      finally { fs.rmSync(s, { force: true }); fs.rmSync(out, { force: true }); }
    }
    return { data: schema.parse(JSON.parse(raw)), raw };
  });
}

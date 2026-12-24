// Server only. Records what really ran: each AI call as it streams, and the source of each function at the moment it ran.
import fs from "node:fs";
import path from "node:path";
import type { z } from "zod";
import { ask } from "@/engine/ai";
import { DIR } from "./state";
import type { CodeRef, TraceStep } from "./types";

const g = globalThis as unknown as { __trace?: Map<string, TraceStep[]> }; const mem: Map<string, TraceStep[]> = (g.__trace ??= new Map());
const file = (rid: string) => path.join(path.dirname(DIR()), `trace-${rid.replace(/[^a-f0-9]/g, "")}.json`);
export function getTrace(rid: string): TraceStep[] { return mem.get(rid) ?? (() => { try { return JSON.parse(fs.readFileSync(file(rid), "utf8")); } catch { return []; } })(); }
export const clearTrace = (rid: string) => { mem.set(rid, []); };
const save = (rid: string) => fs.writeFileSync(file(rid), JSON.stringify(mem.get(rid)));
function begin(rid: string, s: Omit<TraceStep, "state" | "at">) {
  const step: TraceStep = { ...s, state: "run", at: Date.now() }, list = mem.get(rid) ?? getTrace(rid), i = list.findIndex((x) => x.key === s.key);
  if (i >= 0) list[i] = step; else list.push(step);
  mem.set(rid, list); return step;
}
async function finish<T>(rid: string, step: TraceStep, fn: () => Promise<T> | T, out: (r: T) => unknown): Promise<T> {
  const t = performance.now();
  try { const r = await fn(); step.out = out(r); step.state = "done"; return r; }
  catch (e) { step.state = "failed"; step.error = e instanceof Error ? e.message : String(e); throw e; }
  finally { step.ms = Math.round((performance.now() - t) * 10) / 10; save(rid); }
}
/** The source of a function, read from disk, with its line number. */
export function source(rel: string, fn: string): CodeRef {
  const abs = path.join(process.cwd(), rel), lines = fs.readFileSync(abs, "utf8").split(/\r?\n/), a = lines.findIndex((l) => new RegExp(`function ${fn}\\b`).test(l));
  const b = lines.findIndex((l, i) => i > a && l === "}");
  return { file: rel, fn, line: a + 1, source: a < 0 ? "" : lines.slice(a, b + 1).join("\n"), abs: abs.replace(/\\/g, "/") };
}
export const codeStep = <T>(rid: string, key: string, title: string, code: [string, string][], fn: () => Promise<T> | T, out: (r: T) => unknown) => finish(rid, begin(rid, { key, who: "Code", title, code: code.map(([f, n]) => source(f, n)) }), fn, out);
export function aiStep<S extends z.ZodType>(rid: string, key: string, title: string, schema: S, o: Parameters<typeof ask>[1]): Promise<z.infer<S>> {
  const ai: NonNullable<TraceStep["ai"]> = { model: o.model ?? "sonnet", system: o.system, prompt: o.prompt, tools: [], raw: "" };
  return finish(rid, begin(rid, { key, who: "AI", title, ai }), () => ask(schema, { ...o, on: (e) => {
    if (e.type === "model") ai.model = e.model;
    else if (e.type === "tool") ai.tools.push(`${e.name}(${e.input})`);
    else if (e.type === "text") ai.raw += e.text;
    else { ai.tokensIn = e.tokensIn; ai.tokensOut = e.tokensOut; ai.usd = e.usd; }
  } }), (r) => r);
}

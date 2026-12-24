// Server-only module (uses child_process); never import from client components.
import { spawn, execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

/**
 * Real Claude calls without an API key: runs the Claude Code CLI headless
 * (`claude -p`) on the presenter's laptop, authenticated by their Claude login.
 * Context is trimmed (no MCP, no skills, no settings, custom system prompt) so
 * each call carries only what we send.
 */

export type Effort = "low" | "medium" | "high";

export interface ClaudeCallOptions {
  prompt: string;
  systemPrompt: string;
  jsonSchema: object;
  effort?: Effort;
  model?: string; // CLI alias or full id; default from CLAUDE_MODEL or "sonnet"
  readDirs?: string[]; // directories Claude may Read (images, PDFs)
  timeoutMs?: number;
  onEvent?: (e: AiEvent) => void; // set to watch the call live
}
export type AiEvent =
  | { type: "model"; model: string }
  | { type: "tool"; name: string; input: string }
  | { type: "text"; text: string } // the next piece of the answer, exactly as the AI writes it
  | { type: "end"; tokensIn: number; tokensOut: number; usd: number };

/** Turns the CLI's raw event stream into the few events we show. Returns the final result line. */
function watcher(on: (e: AiEvent) => void) {
  let rest = "", tool = "", input = "", result = "";
  return {
    push(chunk: string) {
      const lines = (rest + chunk).split("\n"); rest = lines.pop() ?? "";
      for (const line of lines) {
        let m; try { m = JSON.parse(line); } catch { continue; }
        if (m.type === "result") { result = line; const u = Object.values(m.modelUsage ?? {}) as { inputTokens: number; outputTokens: number; cacheReadInputTokens: number; cacheCreationInputTokens: number }[]; on({ type: "end", tokensIn: u.reduce((a, x) => a + x.inputTokens + x.cacheReadInputTokens + x.cacheCreationInputTokens, 0), tokensOut: u.reduce((a, x) => a + x.outputTokens, 0), usd: m.total_cost_usd ?? 0 }); }
        const e = m.type === "stream_event" ? m.event : null; if (!e) continue;
        if (e.type === "message_start") on({ type: "model", model: e.message.model });
        if (e.type === "content_block_start") { tool = e.content_block.type === "tool_use" ? e.content_block.name : ""; input = ""; }
        if (e.type === "content_block_delta" && e.delta.type === "input_json_delta") { if (tool === "StructuredOutput") on({ type: "text", text: e.delta.partial_json }); else input += e.delta.partial_json; }
        if (e.type === "content_block_stop" && tool && tool !== "StructuredOutput") { on({ type: "tool", name: tool, input }); tool = ""; }
      }
    },
    result: () => result || rest,
  };
}

export interface ClaudeCallResult<T> {
  ok: boolean;
  data?: T;
  error?: string;
  model: string;
  durationMs: number;
  costUsd?: number;
}

let cachedBin: string | null = null;

function resolveClaudeBin(): string {
  if (cachedBin) return cachedBin;
  if (process.env.CLAUDE_BIN) return (cachedBin = process.env.CLAUDE_BIN);
  if (process.platform === "win32") {
    try {
      const cmd = execFileSync("where", ["claude.cmd"], { encoding: "utf8" })
        .split(/\r?\n/)
        .find(Boolean);
      if (cmd) {
        const exe = path.join(
          path.dirname(cmd),
          "node_modules",
          "@anthropic-ai",
          "claude-code",
          "bin",
          "claude.exe",
        );
        if (existsSync(exe)) return (cachedBin = exe);
      }
    } catch {
      /* fall through */
    }
  }
  return (cachedBin = "claude");
}

export function liveAiEnabled(): boolean {
  // Hosted snapshot copies set NEXT_PUBLIC_DEMO_MODE=snapshot: no CLI there.
  return process.env.NEXT_PUBLIC_DEMO_MODE !== "snapshot";
}

export async function callClaude<T>(opts: ClaudeCallOptions): Promise<ClaudeCallResult<T>> {
  const model = opts.model ?? process.env.CLAUDE_MODEL ?? "sonnet";
  const started = Date.now();
  if (!liveAiEnabled()) {
    return { ok: false, error: "Live AI runs on the presenter's laptop only (snapshot mode).", model, durationMs: 0 };
  }

  const args = [
    "-p",
    "--model", model,
    ...(opts.onEvent ? ["--output-format", "stream-json", "--include-partial-messages", "--verbose"] : ["--output-format", "json"]),
    "--json-schema", JSON.stringify(opts.jsonSchema),
    "--system-prompt", opts.systemPrompt,
    "--strict-mcp-config",
    "--disable-slash-commands",
    "--no-session-persistence",
    "--setting-sources", "",
  ];
  if (opts.effort) args.push("--effort", opts.effort);
  if (opts.readDirs?.length) {
    args.push("--tools", "Read", "--allowedTools", "Read");
    for (const d of opts.readDirs) args.push("--add-dir", d);
  } else {
    args.push("--tools", "");
  }

  return new Promise((resolve) => {
    const child = spawn(resolveClaudeBin(), args, {
      cwd: opts.readDirs?.[0] ?? process.cwd(),
      env: { ...process.env },
      windowsHide: true,
    });
    let out = "";
    const watch = opts.onEvent ? watcher(opts.onEvent) : null;
    child.stdout.setEncoding("utf8");
    let err = "";
    const timer = setTimeout(() => child.kill(), opts.timeoutMs ?? 180_000);
    child.stdout.on("data", (b: string) => { if (watch) watch.push(b); else out += b; });
    child.stderr.on("data", (b) => (err += b));
    child.on("error", (e) => {
      clearTimeout(timer);
      resolve({ ok: false, error: `Could not start Claude CLI: ${e.message}`, model, durationMs: Date.now() - started });
    });
    child.on("close", () => {
      clearTimeout(timer);
      const durationMs = Date.now() - started;
      if (watch) out = watch.result();
      try {
        const parsed = JSON.parse(out);
        if (parsed.is_error || parsed.structured_output == null) {
          resolve({
            ok: false,
            error: parsed.result || parsed.subtype || "Claude returned no structured output",
            model,
            durationMs,
            costUsd: parsed.total_cost_usd,
          });
          return;
        }
        resolve({ ok: true, data: parsed.structured_output as T, model, durationMs, costUsd: parsed.total_cost_usd });
      } catch {
        resolve({ ok: false, error: (err || out || "Empty response from Claude CLI").slice(0, 2000), model, durationMs });
      }
    });
    child.stdin.write(opts.prompt);
    child.stdin.end();
  });
}

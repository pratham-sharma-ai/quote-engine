// Server-side home of the event state (Node only). The browser UI and the MCP server
// both read and write this file, so a decision made in Claude/ChatGPT shows up in the UI.
import fs from "node:fs";
import path from "node:path";
import type { Persisted } from "./workspace";

export interface StoredWorkspace { version: number; updated_at: string; updated_by: string; state: Persisted }

export function workspacePath(root = process.env.RFX_ROOT ?? process.cwd()) {
  return path.join(root, ".data", "workspace.json");
}

export function readWorkspace(root?: string): StoredWorkspace | null {
  try {
    return JSON.parse(fs.readFileSync(workspacePath(root), "utf8")) as StoredWorkspace;
  } catch {
    return null;
  }
}

export function writeWorkspace(state: Persisted, updatedBy: string, root?: string): StoredWorkspace {
  const file = workspacePath(root);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const next: StoredWorkspace = { version: (readWorkspace(root)?.version ?? 0) + 1, updated_at: new Date().toISOString(), updated_by: updatedBy, state };
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(next));
  fs.renameSync(tmp, file);
  return next;
}

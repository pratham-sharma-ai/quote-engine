// Call one MCP tool from the command line: npx tsx scripts/mcp-call.ts <tool> '<json args>'
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

async function main() {
  const [tool, json = "{}"] = process.argv.slice(2);
  const root = path.resolve(__dirname, "..");
  const c = new Client({ name: "mcp-call", version: "0.0.1" });
  await c.connect(new StdioClientTransport({ command: process.execPath, args: [path.join(root, "node_modules", "tsx", "dist", "cli.mjs"), path.join(root, "mcp", "server.ts")], cwd: root }));
  const r = await c.callTool({ name: tool, arguments: JSON.parse(json) });
  console.log((r.content as { text: string }[]).map((x) => x.text).join("\n"));
  await c.close();
}
main().catch((e) => { console.error(e); process.exit(1); });

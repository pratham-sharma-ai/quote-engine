// Smoke test: talks to mcp/server.ts over stdio like Claude/ChatGPT would.
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

async function main() {
  const root = path.resolve(__dirname, "..");
  const transport = new StdioClientTransport({ command: process.execPath, args: [path.join(root, "node_modules", "tsx", "dist", "cli.mjs"), path.join(root, "mcp", "server.ts")], cwd: root });
  const client = new Client({ name: "smoke", version: "0.0.1" });
  await client.connect(transport);
  const tools = await client.listTools();
  console.log("TOOLS:", tools.tools.map((t) => t.name).join(", "));
  const show = async (name: string, args: Record<string, unknown> = {}) => {
    const r = await client.callTool({ name, arguments: args });
    const t = (r.content as { text: string }[])[0].text;
    console.log(`\n=== ${name} ${JSON.stringify(args)}${r.isError ? " (ERROR)" : ""}\n${t.split("\n").slice(0, 14).join("\n")}`);
  };
  await show("event_summary");
  await show("list_open_decisions", { vendor: "ganesh", flag: "LOW_CONFIDENCE" });
  await show("explain_line", { sku_id: "CA-COR-006", vendor: "Ganesh" });
  await show("decide", { action: "APPROVE", reason: "test", group: { flag: "LOW_CONFIDENCE" } });
  await show("decide", { action: "APPROVE", reason: "FX at treasury rate is policy", group: { flag: "FX_CONVERSION" } });
  await show("query_event", { sql: "SELECT status, COUNT(*) n FROM quote_lines GROUP BY status ORDER BY n DESC" });
  await show("query_event", { sql: "DELETE FROM quote_lines" });
  await client.close();
}
main().catch((e) => { console.error(e); process.exit(1); });

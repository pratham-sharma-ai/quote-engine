// Smoke test: real Claude call through the CLI helper (no API key).
// Run: npx tsx scripts/smoke-claude.ts
import { callClaude } from "../src/lib/claude-cli";

async function main() {
const res = await callClaude<{ unit: string; value: number }>({
  prompt: 'Vendor line: "Cream Cracker 200g MC - Rs 1,720 per 100 pcs". Extract the unit of measure and the quoted value.',
  systemPrompt: "You extract procurement quote data. Reply only via the structured output.",
  jsonSchema: {
    type: "object",
    properties: { unit: { type: "string" }, value: { type: "number" } },
    required: ["unit", "value"],
  },
  effort: "low",
});
console.log(JSON.stringify(res, null, 2));
process.exit(res.ok ? 0 : 1);
}
main();

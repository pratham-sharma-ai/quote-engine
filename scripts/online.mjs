// Builds the folder that goes online: only the files the finished run needs. No AI programs, no other data.
// Usage: node scripts/online.mjs <folder to fill>
import fs from "node:fs";
import path from "node:path";
const to = path.resolve(process.argv[2] ?? "../online-copy"), from = ".data/recording/.data/flow";
const copy = (f) => { fs.mkdirSync(path.dirname(path.join(to, f)), { recursive: true }); fs.copyFileSync(f, path.join(to, f)); };
const put = (f, t) => { fs.mkdirSync(path.dirname(path.join(to, f)), { recursive: true }); fs.writeFileSync(path.join(to, f), t); };
for (const f of ["src/app/page.tsx", "src/app/layout.tsx", "src/app/globals.css", "src/app/favicon.ico", "src/app/flow/Award.tsx", "src/app/flow/Bits.tsx", "src/app/flow/Quotes.tsx", "src/app/flow/Rfx.tsx", "src/app/rules/Bits.tsx", "src/app/api/flow/route.ts", "src/app/api/flow/export/route.ts", "src/app/api/flow/file/[name]/route.ts",
  "src/flow/act.ts", "src/flow/advise.ts", "src/flow/award.ts", "src/flow/db.ts", "src/flow/online.ts", "src/flow/price.ts", "src/flow/store.ts", "src/flow/types.ts", "src/flow/visit.ts", "src/engine/ui.tsx", "src/checks/types.ts", "src/lib/sql-guard.ts", "src/lib/image-resize.ts", "src/pipeline/words.ts", "postcss.config.mjs"]) copy(f);
// The parts that need the AI are replaced by a refusal, so no AI code is online at all.
const no = `const no = async (): Promise<never> => { throw new Error("This needs the AI, which is off in the online copy."); };\n`;
put("src/flow/read.ts", `/* eslint-disable */\nimport type { Doc, Row } from "./types";\n${no}export const isLive = (_: string) => false;\nexport const forget = (_: Doc) => no(), readQuote = (_: Doc) => no(), readRfx = (_: Doc) => no(), run = (_: Doc, __: (d: Doc) => Promise<void>) => no(), readAnswers = (_: Doc, __: Row[], ___: Row[], ____?: number) => no();\n`);
put("src/flow/rules.ts", `/* eslint-disable */\n${no}export const makeChecks = (_?: number) => no();\n`);
put("src/engine/ai.ts", `/* eslint-disable */\nimport type { z } from "zod";\nexport const ask = async <T extends z.ZodType>(_: T, __: object): Promise<z.infer<T>> => { throw new Error("This needs the AI, which is off in the online copy."); };\n`);
put("src/lib/api-utils.ts", `export const bad = (error: string, status = 400) => Response.json({ error }, { status });\n`);
put("src/app/robots.ts", `export default function robots() { return { rules: { userAgent: "*", disallow: "/" } }; }\n`);
fs.rmSync(path.join(to, "demo"), { recursive: true, force: true }); fs.cpSync(from, path.join(to, "demo"), { recursive: true });
const p = JSON.parse(fs.readFileSync("package.json", "utf8")), all = { ...p.dependencies, ...p.devDependencies }, have = (n) => [n, JSON.parse(fs.readFileSync(`node_modules/${n}/package.json`, "utf8")).version];
put("package.json", JSON.stringify({ name: "quote-engine-demo", version: "1.0.0", private: true, engines: { node: "22.x" }, scripts: { dev: "next dev", build: "next build", start: "next start" }, dependencies: Object.fromEntries(["highs", "lucide-react", "next", "react", "react-dom", "sql.js", "xlsx", "zod", "tailwindcss", "@tailwindcss/postcss", "typescript", "@types/node", "@types/react", "@types/react-dom", "@types/sql.js"].filter((n) => all[n]).map(have)) }, null, 2));
put("next.config.ts", `import path from "node:path";
import type { NextConfig } from "next";
const c: NextConfig = {
  env: { NEXT_PUBLIC_ONLINE: "1" },
  outputFileTracingRoot: path.resolve("."),
  serverExternalPackages: ["sql.js", "highs"],
  outputFileTracingIncludes: { "/api/**": ["./demo/**", "./node_modules/sql.js/dist/sql-wasm.*", "./node_modules/highs/build/**"] },
  headers: async () => [{ source: "/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex" }] }],
  eslint: { ignoreDuringBuilds: true },
};
export default c;
`);
const ts = JSON.parse(fs.readFileSync("tsconfig.json", "utf8")); ts.include = ["**/*.ts", "**/*.tsx", ".next/types/**/*.ts", "next-env.d.ts"]; put("tsconfig.json", JSON.stringify(ts, null, 2));
put(".gitignore", "node_modules\n.next\n.vercel\n.env*\nnext-env.d.ts\n");
console.log("Ready:", to);

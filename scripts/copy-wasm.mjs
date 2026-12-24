import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const src = path.join(path.dirname(require.resolve("sql.js")), "sql-wasm.wasm");
mkdirSync("public", { recursive: true });
copyFileSync(src, path.join("public", "sql-wasm.wasm"));
console.log("copied sql-wasm.wasm -> public/");

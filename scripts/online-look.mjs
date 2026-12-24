// Clicks through the online copy like a visitor. Usage: node scripts/online-look.mjs <address> <folder for pictures>
import fs from "node:fs"; import puppeteer from "puppeteer-core";
const [B, out] = process.argv.slice(2), exe = ["C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"].find((f) => fs.existsSync(f));
const b = await puppeteer.launch({ executablePath: exe, headless: true }), p = await b.newPage(); await p.setViewport({ width: 1366, height: 850 });
const bad = []; p.on("pageerror", (e) => bad.push(String(e))); p.on("console", (m) => m.type() === "error" && bad.push(m.text()));
const btn = async (t) => { const h = await p.waitForSelector(`xpath/.//button[contains(., "${t}") and not(@disabled)]`, { timeout: 15000 }); await h.click(); }, shot = (n) => p.screenshot({ path: `${out}/${n}.png`, fullPage: true }), has = (t) => p.waitForFunction((x) => document.body.innerText.includes(x), { timeout: 20000 }, t);
await p.goto(B, { waitUntil: "networkidle0" }); await has("1. RFx"); await shot("1-rfx");
await btn("2. Quotes"); await shot("2-quotes"); await btn("3. Award"); await has("18,96,063"); await shot("3-award");
await btn("Assumptions"); await p.click("input[type=number]", { clickCount: 3 }); await p.keyboard.type("45"); await p.keyboard.press("Tab"); await has("Something changed"); await btn("Calculate again"); await p.waitForFunction(() => !document.body.innerText.includes("Something changed"), { timeout: 20000 }); await shot("4-changed");
const text = () => p.evaluate(() => document.querySelector(".text-4xl")?.textContent ?? document.body.innerText.slice(0, 300)); console.log("45% limit:", await text());
await p.reload({ waitUntil: "networkidle0" }); await btn("3. Award"); console.log("after reload:", await text());
await btn("Start again"); await btn("Yes"); await btn("3. Award"); await has("18,96,063"); console.log("after start again:", await text());
await p.setViewport({ width: 390, height: 800 }); await shot("5-phone"); console.log("page errors:", bad); await b.close();

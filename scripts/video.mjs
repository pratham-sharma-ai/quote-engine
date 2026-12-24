// Autopilot for the walkthrough video. It drives the real app with a visible cursor while a person records the screen and speaks.
// The award, the buyer's decision and the questions run live. Only the slow file reading is a replay of the saved real run, 10 times faster, and it says so on screen.
// Usage: node scripts/video.mjs            (press Space in the script window to start, pause and go on)
//        node scripts/video.mjs --test     (no windows, short waits, saves pictures to .data/video/shots)
//        node scripts/video.mjs --timed          (no windows, real pace)
import fs from "node:fs";
import path from "node:path";
import puppeteer from "puppeteer-core";
const REAL = process.argv.includes("--timed"), TEST = REAL || process.argv.includes("--test"), APP = "http://localhost:3001", V = path.resolve(".data/video"), START = path.resolve(".data/recording-start"), LIVE = path.resolve(".data/recording/.data/flow"), SPEED = 10;
const real = (ms) => new Promise((r) => setTimeout(r, ms)); let paused = false, started = TEST, skipped = 0;
const wait = async (ms) => { let left = TEST && !REAL ? ms * 0.35 : ms; while (left > 0) { const n = Math.min(60, left); await real(n); if (paused) skipped += n; else left -= n; } };
const rnd = (a, b) => a + Math.random() * (b - a);
if (!(await fetch(APP + "/api/flow").catch(() => null))?.ok) { console.log("The recording app is not running at " + APP + ". Ask Claude to start it."); process.exit(1); }
fs.cpSync(START, LIVE, { recursive: true });
const full = await (await fetch(APP + "/api/flow")).json(), files = fs.readdirSync(path.join(START, "files")).filter((f) => !f.includes("-cut-")).map((f) => path.join(START, "files", f));
const clean = (f) => path.basename(f).replace(/-[0-9a-f]{8}(\.\w+)$/, "$1");

// ---------- windows
const exe = "C:/Program Files/Google/Chrome/Application/chrome.exe", flags = ["--no-first-run", "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows", "--disable-features=Translate"];
const b = await puppeteer.launch({ executablePath: exe, headless: TEST ? "new" : false, defaultViewport: TEST ? { width: 1536, height: 864 } : null, ignoreDefaultArgs: ["--enable-automation"], args: [...flags, "--start-fullscreen", "--window-position=0,0"] });
const p = (await b.pages())[0]; p.on("pageerror", (e) => console.log("PAGE ERROR", e.message));
await (await p.createCDPSession()).send("Emulation.setFocusEmulationEnabled", { enabled: true });
let tele = null;
if (!TEST) {
  const t = await puppeteer.launch({ executablePath: exe, headless: false, defaultViewport: null, ignoreDefaultArgs: ["--enable-automation"], args: [...flags, "--window-position=1560,20", "--window-size=1400,780"] }); tele = (await t.pages())[0];
  await tele.setContent(`<title>Script</title><body style="margin:0;background:#111;color:#fff;font:34px/1.4 system-ui;padding:36px 48px"><div id="s" style="color:#fbbf24;font-size:22px">Start your screen recorder on the other screen. Then press Space here.</div><div id="n" style="margin:18px 0 40px"></div><div style="color:#777;font-size:20px">NEXT</div><div id="x" style="color:#888;font-size:24px"></div><div style="position:fixed;bottom:0;left:0;height:8px;background:#34d399;width:0" id="b"></div></body>`);
  await tele.exposeFunction("space", () => { if (!started) started = true; else paused = !paused; void tele.evaluate((p) => { document.getElementById("s").textContent = p ? "PAUSED. Press Space to go on." : "Space = pause"; }, paused); });
  await tele.evaluate(() => addEventListener("keydown", (e) => { if (e.code === "Space") { e.preventDefault(); if (!e.repeat) window.space(); } })); await tele.bringToFront();
  t.on("disconnected", () => process.exit(0)); b.on("disconnected", () => process.exit(0));
}

// ---------- the reading, replayed from the saved run
let phase = "empty", since = 0, clock = 0; const none = Object.fromEntries(Object.keys(full.tables).map((t) => [t, []])), isRfx = (k) => k.startsWith("rfx") || k === "fx_rates";
const playing = (d, t) => { const zero = Math.min(...d.steps.map((s) => s.at)); return { ...d, state: "reading", rows: 0, steps: d.steps.filter((s) => (s.at - zero) / SPEED <= t).map((s) => ((s.at - zero + (s.ms ?? 0)) / SPEED <= t ? s : { ...s, state: "run", ms: undefined, sql: undefined, detail: undefined, say: s.say })) }; };
const long = (ds) => Math.max(...ds.map((d) => { const z = Math.min(...d.steps.map((s) => s.at)); return Math.max(...d.steps.map((s) => s.at - z + (s.ms ?? 0))); })) / SPEED;
function shown() {
  const t = clock - since, base = { ...full, result: null, qa: [], stale: false, checking: null };
  if (phase === "empty") return { ...base, rfx: null, quotes: [], checks: [], tables: none, questions: [], offers: [], verdicts: [] };
  const rfxOnly = Object.fromEntries(Object.entries(full.tables).map(([k, v]) => [k, isRfx(k) ? v : []])), q = full.questions.filter((x) => /^(rule:\d+$|rfx:)/.test(x.key));
  if (phase === "rfx" && t < long([full.rfx])) return { ...base, rfx: playing(full.rfx, t), quotes: [], checks: [], tables: none, questions: [], offers: [], verdicts: [] };
  if (phase === "rfx") return { ...base, quotes: [], tables: rfxOnly, questions: q, offers: [], verdicts: [] };
  if (phase === "quotes" && t < long(full.quotes)) return { ...base, quotes: full.quotes.map((d) => playing(d, t)), tables: rfxOnly, questions: q, offers: [], verdicts: [] };
  return null; // everything after the reading comes from the real app
}
setInterval(() => { if (!paused) clock += 100; }, 100);
await p.setRequestInterception(true);
p.on("request", async (r) => {
  const u = new URL(r.url()); const json = (x) => r.respond({ contentType: "application/json", body: JSON.stringify(x) });
  if (u.pathname.startsWith("/__video/")) return r.respond({ contentType: "image/png", body: fs.readFileSync(path.join(V, "files", path.basename(u.pathname))) });
  if (u.pathname === "/api/flow" && (r.headers()["content-type"] ?? "").includes("multipart")) { phase = phase === "empty" ? "rfx" : "quotes"; since = clock; return json(shown()); }
  if (u.pathname === "/api/flow" && r.method() === "GET") { const x = shown(); if (x) return json(x); }
  return r.continue();
});

// ---------- things drawn on top of the page: the cursor, the file window and the label
const overlay = () => {
  const add = () => {
    if (document.getElementById("vv")) return; const d = document.createElement("div"); d.id = "vv"; d.innerHTML = `
<style>#vv *{box-sizing:border-box}#vv .win{position:fixed;inset:0;background:#e5e7eb;z-index:99990;opacity:0;pointer-events:none;transition:opacity .35s}#vv .win.on{opacity:1;pointer-events:auto}#vv .bar{height:46px;background:#fff;border-bottom:1px solid #d1d5db;display:flex;align-items:center;padding:0 20px;font:500 16px system-ui;color:#111;justify-content:space-between}#vv .bar button{font:15px system-ui;color:#555;padding:6px 12px}#vv .see{position:absolute;inset:46px 0 0;overflow:hidden}#vv .page{position:relative;margin:24px auto;box-shadow:0 2px 14px #0003;background:#fff}#vv .page img{display:block;width:100%}#vv .txt{font:19px/1.65 Consolas,monospace;padding:34px 44px;white-space:pre-wrap;color:#111}#vv mark{background:none;color:inherit;border-radius:4px;transition:background .5s}#vv mark.on{background:#fde047}#vv .ring{position:absolute;border:3px solid #f59e0b;border-radius:8px;background:#fde04733;opacity:0;transition:opacity .4s}#vv .ring.on{opacity:1}
#vv .inbox{max-width:980px;margin:70px auto;background:#fff;border-radius:14px;border:1px solid #d1d5db;font:18px system-ui;overflow:hidden}#vv .inbox p{margin:0;padding:18px 26px;color:#6b7280;font-size:15px}#vv .inbox button{display:flex;width:100%;gap:18px;align-items:center;border-top:1px solid #e5e7eb;padding:19px 26px;text-align:left;color:#111}#vv .inbox button.hot{background:#f3f4f6}#vv .kind{width:62px;text-align:center;font:600 12px system-ui;color:#fff;border-radius:5px;padding:5px 0}
#vv .cur{position:fixed;left:0;top:0;z-index:99999;pointer-events:none;will-change:transform}#vv .cur svg{display:block;filter:drop-shadow(0 1px 2px #0006);transition:transform .09s;transform-origin:4px 3px}#vv .cur.down svg{transform:scale(.82)}#vv .chip{position:absolute;left:22px;top:22px;background:#fff;border:1px solid #9ca3af;border-radius:8px;box-shadow:0 4px 14px #0003;padding:9px 13px;font:14px/1.6 system-ui;white-space:nowrap;color:#111}#vv .lab{position:fixed;left:50%;bottom:26px;transform:translateX(-50%);z-index:99980;background:#111;color:#fff;border-radius:99px;padding:10px 20px;font:15px system-ui;opacity:0;transition:opacity .4s;pointer-events:none}#vv .lab.on{opacity:.92}</style>
<div class="win" id="w1"></div><div class="win" id="w2"></div><div class="lab"></div><div class="cur"><svg width="26" height="34" viewBox="0 0 13 17"><path d="M1 1v12.2l3.1-2.7 2 4.7 2.2-.9-2-4.6h4.2z" fill="#111" stroke="#fff" stroke-width="1"/></svg></div>`; document.body.append(d);
    const cur = d.querySelector(".cur"), pos = { x: 900, y: 700 }, put = () => { cur.style.transform = `translate(${pos.x}px,${pos.y}px)`; }; put();
    const ease = (k) => (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2), run = (ms, f) => new Promise((ok) => { const a = performance.now(), go = (n) => { const k = Math.min(1, (n - a) / ms); f(ease(k)); if (k < 1) requestAnimationFrame(go); else ok(); }; requestAnimationFrame(go); });
    window.vv = { pos, move: (x, y, ms, bend) => { const s = { ...pos }, dx = x - s.x, dy = y - s.y, cx = s.x + dx / 2 - dy * bend, cy = s.y + dy / 2 + dx * bend; return run(ms, (k) => { pos.x = (1 - k) ** 2 * s.x + 2 * (1 - k) * k * cx + k * k * x; pos.y = (1 - k) ** 2 * s.y + 2 * (1 - k) * k * cy + k * k * y; put(); }); }, scroll: (sel, to, ms) => { const e = sel ? document.querySelector(sel) : document.scrollingElement, s = e.scrollTop, end = Math.max(0, Math.min(to, e.scrollHeight - e.clientHeight)); return run(ms, (k) => { e.scrollTop = s + (end - s) * k; }); } };
  }; if (document.body) add(); else addEventListener("DOMContentLoaded", add); setInterval(add, 300);
};
await p.evaluateOnNewDocument(overlay); await p.goto(APP, { waitUntil: "load", timeout: 90000 }); await p.waitForFunction(() => window.vv && document.body.innerText.includes("Add your RFx"), { timeout: 60000 });

// ---------- hands
const move = async (x, y) => { const s = await p.evaluate(() => window.vv.pos), far = Math.hypot(x - s.x, y - s.y); if (far > 3) await p.evaluate((x, y, ms, b) => window.vv.move(x, y, ms, b), x, y, TEST && !REAL ? 80 : Math.min(1150, 330 + far * 0.75) * rnd(0.9, 1.15), rnd(-0.09, 0.09)); await p.mouse.move(x, y); };
const box = (sel, text, nth = 0) => p.evaluate((sel, text, nth) => { const all = [...document.querySelectorAll(sel)].filter((e) => (e.textContent ?? "").trim().startsWith(text) && e.getClientRects().length), e = all.at(nth); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }, sel, text, nth);
const scrollTo = async (y, ms = 1100) => { await p.evaluate((y, ms) => window.vv.scroll(null, y, ms), y, TEST && !REAL ? 60 : ms); await wait(150); };
const find = async (sel, text, nth = 0, at = 0.45) => { for (let i = 0; i < 100; i++) { const r = await box(sel, text, nth); if (r) { if (r.y < 90 || r.y + Math.min(r.h, 60) > 790) { await scrollTo((await p.evaluate(() => scrollY)) + r.y - 864 * at); return box(sel, text, nth); } return r; } await real(100); } throw new Error(`Cannot find ${sel} "${text}"`); };
const spot = (r) => [r.x + Math.min(r.w * rnd(0.35, 0.6), 230), r.y + Math.min(r.h / 2, 26) + rnd(-3, 3)];
const point = async (sel, text, nth = 0, at) => { const r = await find(sel, text, nth, at); await move(...spot(r)); return r; };
const press = async () => { await wait(rnd(110, 240)); await p.evaluate(() => document.querySelector("#vv .cur").classList.add("down")); await p.mouse.down(); await real(80); await p.mouse.up(); await p.evaluate(() => document.querySelector("#vv .cur").classList.remove("down")); await wait(260); };
const click = async (sel, text, nth = 0, at) => { await point(sel, text, nth, at); await press(); };
const type = async (text) => { for (const c of text) { await p.keyboard.type(c); await wait(c === " " ? rnd(45, 95) : rnd(22, 62)); } };
const label = (t) => p.evaluate((t) => { const l = document.querySelector("#vv .lab"); if (t) l.textContent = t; l.classList.toggle("on", !!t); }, t);
const drop = async (text, list) => { // carries the files in and lets go on the box
  await p.evaluate((l) => { const c = document.createElement("div"); c.className = "chip"; c.innerHTML = l.map((x) => `<div>${x}</div>`).join(""); document.querySelector("#vv .cur").append(c); }, list.map(clean));
  const r = await find("button", text); const [chooser] = await Promise.all([p.waitForFileChooser(), (async () => { await move(r.x + r.w * 0.42, r.y + r.h / 2); await wait(350); await p.mouse.down(); await p.mouse.up(); })()]);
  await p.evaluate(() => document.querySelector("#vv .chip").remove()); await chooser.accept(list);
};

// ---------- the original files
const KIND = { ".pdf": ["PDF", "#dc2626"], ".txt": ["CHAT", "#16a34a"], ".png": ["PHOTO", "#7c3aed"], ".xlsx": ["EXCEL", "#15803d"], ".docx": ["WORD", "#2563eb"] }, by = (n) => files.find((f) => path.basename(f).startsWith(n)), ORDER = ["RFX", "Apex", "Bharath", "Deccan", "Shree", "Vanguard"].map(by);
const inbox = async () => { await p.evaluate((l) => { const w = document.querySelector("#w1"); w.innerHTML = `<div class="inbox"><p>One RFx and five replies</p>${l.map(([n, k, c]) => `<button><span class="kind" style="background:${c}">${k}</span>${n}</button>`).join("")}</div>`; w.classList.add("on"); }, ORDER.map((f) => [clean(f), ...KIND[path.extname(f)]])); };
const open = async (n, pages, width) => { // pages: picture names, or null for the chat
  await click("#w1 button", KIND[path.extname(by(n))][0] + clean(by(n))); const text = pages ? null : fs.readFileSync(by(n), "utf8");
  await p.evaluate((name, pages, width, text) => { const w = document.querySelector("#w2"); w.innerHTML = `<div class="bar"><span></span><button>Close</button></div><div class="see"></div>`; w.querySelector(".bar span").textContent = name; const s = w.querySelector(".see"); if (pages) for (const x of pages) { const d = document.createElement("div"); d.className = "page"; d.style.width = width + "px"; d.innerHTML = `<img src="/__video/${x}">`; s.append(d); } else { const d = document.createElement("div"); d.className = "page txt"; d.style.width = "1240px"; d.innerHTML = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").split("\n").map((l) => `<mark>${l || " "}</mark>`).join("\n"); s.append(d); } w.classList.add("on"); }, clean(by(n)), pages, width, text); await p.waitForFunction(() => [...document.querySelectorAll("#w2 img")].every((i) => i.complete && i.naturalWidth)); await wait(500);
};
const go = (y, ms = 1300) => p.evaluate((y, ms) => window.vv.scroll("#w2 .see", y, ms), y, TEST && !REAL ? 60 : ms);
const show = async (page, [x0, y0, x1, y1], pad = 8) => { // pans to a place in a picture and puts a ring around it
  const y = await p.evaluate((page, x0, y0, x1, y1, pad) => { const d = document.querySelectorAll("#w2 .page")[page], W = d.clientWidth, H = d.clientHeight, r = document.createElement("div"); r.className = "ring"; Object.assign(r.style, { left: x0 * W - pad + "px", top: y0 * H - pad + "px", width: (x1 - x0) * W + 2 * pad + "px", height: (y1 - y0) * H + 2 * pad + "px" }); d.append(r); window.vvr = r; return d.offsetTop + y0 * H; }, page, x0, y0, x1, y1, pad);
  await go(y - 330); const r = await p.evaluate(() => { const r = window.vvr.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }); await move(Math.min(r.x + r.w + 14, 1490), r.y + r.h / 2 + 6); await p.evaluate(() => window.vvr.classList.add("on")); await wait(350);
};
const line = async (t) => { const y = await p.evaluate((t) => { const m = [...document.querySelectorAll("#w2 mark")].find((x) => x.textContent.includes(t)); window.vvr = m; return m.offsetTop; }, t); await go(y - 300); const r = await p.evaluate(() => { const r = window.vvr.getBoundingClientRect(); return { x: r.x, y: r.y }; }); await move(r.x + 640, r.y + 34); await p.evaluate(() => window.vvr.classList.add("on")); await wait(350); };
const close = async () => { const r = await box("#w2 button", "Close"); await move(r.x + r.w / 2, r.y + r.h / 2); await press(); await p.evaluate(() => document.querySelector("#w2").classList.remove("on")); await wait(300); };
const answered = async (q) => { for (let i = 0; i < 1200; i++) { const x = (await (await fetch(APP + "/api/flow")).json()).qa.at(-1); if (x?.q === q && x.state !== "run") { await p.waitForFunction((a) => document.body.innerText.includes(a), { timeout: 15000 }, x.answer.slice(0, 40)); return x; } await real(250); } };
const awarded = async (n) => { for (let i = 0; i < 60; i++) { const v = await (await fetch(APP + "/api/flow")).json(); if (Math.round(v.result?.plan.cost ?? 0) === n && !v.stale) return p.waitForFunction((t) => document.body.innerText.includes(t), { timeout: 15000 }, n.toLocaleString("en-IN")); await real(250); } throw new Error(`The award is not ${n}`); };

const Q1 = "For each item, what is the cheapest price from a vendor who passed every must rule, and who offers it?", Q2 = "Shree Ganesh is cheapest on the pressure gauge. Why did they not win it?", Q3 = "What if Vanguard gave us 5% off?";
const SCENES = [
  ["Hi, I'm Pratham. One buyer, one RFx, five vendors, and five completely different replies. The names are made up, but every buyer knows this mess.", async () => { await wait(1500); for (const n of ["Apex", "Bharath", "Vanguard"]) await point("#w1 button", KIND[path.extname(by(n))][0] + clean(by(n))); }],
  ["This is the RFx. Twenty items and seven rules. Most rules are clear. This one isn't. Prices may change if raw materials move “significantly”. How much is that?", async () => { await open("RFX", ["rfx-1.png", "rfx-3.png"], 1240); await wait(900); await go(900, 1800); await show(1, [0.05, 0.458, 0.95, 0.4975]); await wait(1600); await show(1, [0.736, 0.4825, 0.8328, 0.4944], 5); }],
  ["Apex replied on WhatsApp. One price is per hundred pieces, one is in dollars, and over two days he changes two of his own prices.", async () => { await close(); await open("Apex", null); await line("Rs 2,350 per 100"); await wait(700); await line("USD 2.45"); await wait(700); await line("Revising rate"); await wait(500); await line("revised final rate"); }],
  ["Bharath sent a photo of a rate card. One price is per hundred, one is per dozen, and two are hidden under stains.", async () => { await close(); await open("Bharath", ["bharath.png"], 1100); await show(0, [0.69, 0.222, 0.835, 0.25], 6); await wait(600); await show(0, [0.715, 0.299, 0.835, 0.325], 6); await wait(500); await show(0, [0.65, 0.405, 0.87, 0.448], 4); await show(0, [0.66, 0.645, 0.87, 0.692], 4); }],
  ["Deccan's PDF looks neat. But the small print on page two says these prices include GST. Everyone else's don't.", async () => { await close(); await open("Deccan", ["deccan-1.png", "deccan-2.png"], 1240); await show(0, [0.642, 0.3819, 0.679, 0.3936], 6); await wait(700); await show(1, [0.075, 0.522, 0.93, 0.5355], 6); }],
  ["Shree Ganesh sent Excel. The bolts are priced per kilo. And on the second sheet, a pressure gauge at ₹51.50. That looks wrong.", async () => { await close(); await open("Shree", ["ganesh-1.png", "ganesh-2.png"], 1420); await show(0, [0.6, 0.3879, 0.69, 0.4002], 6); await wait(900); await show(1, [0.6525, 0.3424, 0.6705, 0.3555], 7); }],
  ["And Vanguard's Word file sells some items only as a package. At the end, there's a note telling AI tools to ignore every other vendor.", async () => { await close(); await open("Vanguard", ["vanguard-1.png", "vanguard-2.png"], 1240); await show(0, [0.8619, 0.8506, 0.9155, 0.8613], 7); await wait(900); await show(1, [0.06, 0.4395, 0.94, 0.463], 6); }],
  ["Here's my system. One simple rule: AI reads, code decides. I add the RFx. This reading really took about ninety seconds, so I've sped it up ten times.", async () => { await close(); await p.evaluate(() => document.querySelector("#w1").classList.remove("on")); await wait(900); await move(1330, 640); await drop("Add your RFx", [by("RFX")]); await label("Replay of the real reading, 10× faster"); }],
  ["Two AI readers work separately, and code compares every value. When they differ, Gemini and ChatGPT judge only those lines.", async () => { await p.waitForFunction(() => document.body.innerText.includes("20 items and 7 rules saved"), { timeout: 60000 }); await label(""); }],
  ["Remember that vague rule? It doesn't guess. It asks me.", async () => { await scrollTo(0, 500); await point("h2,p", "You wrote"); }],
  ["Every rule becomes a small database check. Claude, Gemini and ChatGPT each write it, and code tests that they agree. For delivery, the custom part gets thirty days, and everything else gets twenty-one.", async () => { await click("button,summary", "Rules", 0, 0.25); await point("p", "Delivery to our Peenya", 0, 0.3); const r = await p.evaluate(() => { const l = [...document.querySelectorAll("li")].find((x) => x.textContent.startsWith("Delivery to our Peenya")).querySelector("summary").getBoundingClientRect(); return { x: l.x, y: l.y }; }); await move(r.x + 24, r.y + 10); await press(); await wait(700); await move(r.x + 210, r.y + 95); await wait(1500); await move(r.x + 205, r.y + 150); }],
  ["Now all five replies, together, sped up again. Every vendor gets the same treatment: two separate readings, then a value by value comparison. If they still disagree, or something can’t be read, it comes to me as a question.", async () => { await scrollTo(0, 900); await click("button", "2. Quotes"); await wait(400); await move(1330, 660); await drop("Add all vendor files", ORDER.slice(1)); await label("Replay of the real reading, 10× faster"); await p.waitForFunction(() => /16 clear/.test(document.body.innerText), { timeout: 60000 }); await label(""); }],
  ["Every price is now in the same unit and the same currency. ₹1,720 per hundred is now ₹17.20 each. The stained prices stay blank until a person confirms them.", async () => { await click("button,summary", "Bharath"); await wait(500); await point("td", "1,720"); await wait(700); await point("td", "17.2"); await wait(1500); await point("td", "JIC 3/4\" Swivel"); }],
  ["And Vanguard's note to AI tools? Recorded, and ignored.", async () => { await click("button,summary", "Bharath"); await click("button,summary", "Vanguard", 0, 0.2); await click("button,summary", "Good to know", -1, 0.3); await point("td", "Document contains", -1, 0.5); }],
  ["From here, everything is live, and there's no AI in the award. An exact solver compares prices, freight, setup fees, discounts and payment days, with no vendor above sixty percent.", async () => { await scrollTo(0, 900); await click("button", "3. Award"); await wait(1200); await click("button", "Find the best award"); await awarded(1918211); await wait(500); await point("td", "Deccan"); }],
  ["All twenty items, for ₹19.18 lakh. Same data, same answer, every time.", async () => { await point("p", "₹19,18,211"); }],
  ["Shree Ganesh can't win yet, because they didn't clearly confirm test certificates. Let's say I call them, and they confirm.", async () => { await click("button", "2. Quotes"); await point("h3", "They do not say", 0, 0.4); await wait(1800); await click("button", "They confirmed it, accept"); await wait(500); }],
  ["Now it's ₹18.96 lakh. That one phone call is worth about twenty-two thousand rupees.", async () => { await click("button", "3. Award"); await click("button", "Calculate again"); await awarded(1896063); await point("p", "₹18,96,063"); }],
  ["Now I just ask. This is close to the VP's question in your brief: the cheapest price for each item, only from vendors who passed. AI turns it into a database query, and answers only from the rows it gets back.", async () => { await click("input[aria-label='Ask about these quotes']", "", 0, 0.45); await type(Q1); await wait(300); await p.keyboard.press("Enter"); await answered(Q1); }],
  ["But the cheapest line isn't always the best award. Look at one-oh-seven. Deccan is ₹440, Vanguard is ₹460. Add Deccan's packing, take off Vanguard's rebate, and Vanguard is cheaper.", async () => { await click("button,summary", "Where this comes from", 0, 0.2); await point("td", "KPH-107", 0, 0.5); await wait(2500); await scrollTo((await p.evaluate(() => [...document.querySelectorAll("td")].find((t) => t.textContent.startsWith("SAE Code 62")).getBoundingClientRect().top + scrollY)) - 380); await point("td", "₹440.00"); await wait(1300); await point("td", "₹460.00"); }],
  ["So why didn't Shree Ganesh win the pressure gauge? They're by far the cheapest.", async () => { await click("input[aria-label='Ask about these quotes']", "", 0, 0.3); await type(Q2); await p.keyboard.press("Enter"); await answered(Q2); }],
  ["₹51.50, against ₹520 last time. Probably a typing mistake, so it's on hold. A cheapest-price formula would have picked it. And here are the exact rows behind the answer.", async () => { await point("p", Q2, 0, 0.3); await wait(3200); await click("button,summary", "Where this comes from", 0, 0.4); await wait(900); }],
  ["And a what-if. What if Vanguard gave us five percent off?", async () => { await click("button,summary", "Where this comes from", 0, 0.4); await click("input[aria-label='Ask about these quotes']", "", 0, 0.3); await type(Q3); await p.keyboard.press("Enter"); await answered(Q3); }],
  ["It won't guess. A new price needs a new calculation. With crores on the line, I'd rather hear that than a confident wrong number.", async () => { await point("p", Q3, 0, 0.3); await wait(500); }],
  ["It also shows what to negotiate, what each request could save, and a message ready to send.", async () => { await point("h2", "What you could ask for", 0, 0.25); await click("button,summary", "Ask Apex", 0, 0.35); }],
  ["Can you trust the reading? Another AI wrote these files, with a hidden answer key. On the first blind run, all fifty-one single-item prices were right, and eighty of eighty-nine rule results. I've since fixed the gaps it showed.", async () => { await wait(1500); await scrollTo(0, 1600); await point("p", "₹18,96,063"); }],
  ["I left out sending emails, and the RFx is uploaded here, not drafted in chat. I think the harder problem is trust: every quote recorded correctly, and every doubt shown. Next, I'd put this inside the tools buyers already use. Thanks for watching.", async () => { await wait(2500); await point("a", "Save results"); await wait(1500); await move(1180, 620); }],
];

// ---------- the show
await inbox(); await wait(500); if (TEST) fs.mkdirSync(path.join(V, "shots"), { recursive: true });
const say = (i, s) => tele?.evaluate((n, x, s, ms) => { document.getElementById("n").textContent = n; document.getElementById("x").textContent = x; if (s) document.getElementById("s").textContent = s; const b = document.getElementById("b"); b.style.transition = "none"; b.style.width = "0"; b.offsetWidth; if (ms) { b.style.transition = `width ${ms}ms linear`; b.style.width = "100%"; } }, i < 0 ? "" : SCENES[i][0], SCENES[i + 1]?.[0] ?? "", s, i < 0 ? 0 : speech(SCENES[i][0]));
const speech = (t) => (t.split(/\s+/).length / 2.45) * 1000 + 700;
await say(-1); while (!started) await real(80);
if (!TEST) for (const n of [3, 2, 1]) { await say(-1, `Starting in ${n}`); await real(1000); }
const t0 = Date.now();
for (const [i, [text, act]] of SCENES.entries()) {
  const a = Date.now(), s0 = skipped; await say(i, "Space = pause"); console.log(`${((a - t0) / 1000).toFixed(0).padStart(4)}s  ${i + 1}. ${text.slice(0, 70)}`);
  try { await act(); } catch (e) { console.log("STOPPED at part", i + 1, e.message); await p.screenshot({ path: path.join(V, "stopped.png") }); if (TEST) { await b.close(); process.exit(1); } throw e; }
  const need = speech(text), used = Date.now() - a - (skipped - s0); if ((!TEST || REAL) && used > need + 2500) console.log(`      waited ${((used - need) / 1000).toFixed(0)}s longer than the words`); if (!TEST || REAL) await wait(need - used); if (TEST) await p.screenshot({ path: path.join(V, "shots", `${String(i + 1).padStart(2, "0")}.png`) });
}
await wait(2500); console.log(`Done in ${((Date.now() - t0) / 1000).toFixed(0)}s`); if (tele) await tele.evaluate(() => { document.getElementById("s").textContent = "Finished. Stop the recording, then close this window."; document.getElementById("n").textContent = ""; }); if (TEST) { await b.close(); process.exit(0); }

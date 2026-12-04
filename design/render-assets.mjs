// Renders the Chrome Web Store screenshots (1280x800) and promo tiles
// (440x280 small, 1400x560 marquee) from the real extension UI typing into
// the test pages. Run: npm run assets
import { chromium } from "playwright";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "store");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "typeferry-assets-"));

const ext = path.join(tmp, "ext");
fs.cpSync(path.join(root, "extension"), ext, { recursive: true });
const m = JSON.parse(fs.readFileSync(path.join(ext, "manifest.json"), "utf8"));
m.host_permissions = ["http://127.0.0.1/*"];
fs.writeFileSync(path.join(ext, "manifest.json"), JSON.stringify(m, null, 2));
fs.appendFileSync(path.join(ext, "background.js"), '\nimport * as tfc from "./controller.js";\nself.__tf = tfc;\n');

const server = http.createServer((req, res) => {
  const file = path.join(root, "test", decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (!fs.existsSync(file)) return res.writeHead(404).end();
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;

const ctx = await chromium.launchPersistentContext(path.join(tmp, "profile"), {
  channel: "chromium",
  headless: !process.env.HEADED,
  deviceScaleFactor: 1,
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`],
});
const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
const extId = new URL(sw.url()).host;

const b64 = (p) => "data:image/png;base64," + fs.readFileSync(p).toString("base64");
const icon128 = b64(path.join(root, "extension/icons/icon128.png"));

async function openPanel(settings) {
  await sw.evaluate((s) => chrome.storage.local.set(s), settings);
  const panel = await ctx.newPage();
  await panel.setViewportSize({ width: 400, height: 736 });
  await panel.goto(`chrome-extension://${extId}/sidepanel.html`);
  await panel.waitForTimeout(300);
  return panel;
}
const typeVia = (url, text, opts) =>
  sw.evaluate(async ({ url, text, opts }) => {
    const [t] = await chrome.tabs.query({ url });
    await self.__tf.startTyping(t.id, text, opts);
  }, { url, text, opts });

async function compose(file, caption, pageShot, panelShot) {
  const p = await ctx.newPage();
  await p.setViewportSize({ width: 1280, height: 800 });
  await p.setContent(`<html><body style="margin:0;width:1280px;height:800px;overflow:hidden;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif">
    <div style="height:64px;display:flex;align-items:center;gap:14px;padding:0 28px;background:linear-gradient(110deg,#14b0bb,#1b4fae);color:#fff">
      <img src="${icon128}" width="40" height="40"><span style="font-size:23px;font-weight:650;letter-spacing:.2px">${caption}</span></div>
    <div style="display:flex;height:736px">
      <img src="${b64(pageShot)}" width="880" height="736" style="display:block">
      <img src="${b64(panelShot)}" width="400" height="736" style="display:block;border-left:1px solid #cfd5df;box-shadow:-6px 0 18px rgba(0,0,0,.08)">
    </div></body></html>`);
  await p.screenshot({ path: file });
  await p.close();
}

const ESSAY =
  "Please update the mailing address on my account to 42 Harbour Road, Unit 7, Lakeside, CA 94016, " +
  "effective from the first of next month. My customer reference is AC-58217-QX and the new " +
  "contact number is +1 (555) 014-2297. Thank you for your help.";
const CODE = "function median(values) {\n  const s = [...values].sort((a, b) => a - b);\n  const mid = Math.floor(s.length / 2);\n  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;\n}";
const shots = path.join(tmp, "shots");
fs.mkdirSync(shots);

// ---- Screenshot 1: typing into a paste-blocked exam form ----
{
  const panel = await openPanel({ text: ESSAY, delay: 45, jitter: true, countdown: 3, newline: "enter", tab: "tab" });
  const page = await ctx.newPage();
  await page.setViewportSize({ width: 880, height: 736 });
  const url = `${base}/paste-blocked.html`;
  await page.goto(url);
  await page.type("#name", "Alex Morgan");
  await page.focus("#answer");
  await page.keyboard.press("ControlOrMeta+V");
  await page.focus("#answer");
  await typeVia(url, ESSAY, { delay: 45, jitter: false, newline: "enter", tab: "tab" });
  await page.waitForTimeout(7000);
  await page.screenshot({ path: path.join(shots, "1-page.png") });
  await panel.screenshot({ path: path.join(shots, "1-panel.png") });
  await page.close();
  await panel.close();
}
await compose(path.join(out, "screenshots/1-paste-blocked.png"), "Paste blocked? Typeferry types it for you, key by key", path.join(shots, "1-page.png"), path.join(shots, "1-panel.png"));

// ---- Screenshot 2: code editor ----
{
  const panel = await openPanel({ text: CODE, delay: 20, jitter: false, countdown: 0, newline: "enter", tab: "tab" });
  const page = await ctx.newPage();
  await page.setViewportSize({ width: 880, height: 736 });
  const url = `${base}/editors.html`;
  await page.goto(url);
  await page.waitForFunction(() => window.cm && window.monacoEd && window.quill, null, { timeout: 30000 });
  await page.click("#cm .cm-content");
  await typeVia(url, CODE, { delay: 2, jitter: false, newline: "enter", tab: "tab" });
  await page.waitForFunction((c) => window.cm.state.doc.toString() === c, CODE, { timeout: 20000 });
  await page.click("#monaco .view-lines");
  await typeVia(url, CODE, { delay: 20, jitter: false, newline: "enter", tab: "tab" });
  await page.waitForTimeout(2600);
  await page.screenshot({ path: path.join(shots, "2-page.png") });
  await panel.screenshot({ path: path.join(shots, "2-panel.png") });
  await page.close();
  await panel.close();
}
await compose(path.join(out, "screenshots/2-code-editors.png"), "Works in code editors and rich-text editors too", path.join(shots, "2-page.png"), path.join(shots, "2-panel.png"));

// ---- Screenshot 3: finished, with settings and tips ----
{
  const panel = await openPanel({ text: ESSAY, delay: 25, jitter: true, countdown: 5, newline: "enter", tab: "4" });
  const page = await ctx.newPage();
  await page.setViewportSize({ width: 880, height: 736 });
  const url = `${base}/paste-blocked.html`;
  await page.goto(url);
  await page.type("#name", "Alex Morgan");
  await page.focus("#answer");
  await typeVia(url, ESSAY, { delay: 1, jitter: false, newline: "enter", tab: "tab" });
  await page.waitForFunction((t) => document.getElementById("answer").value === t, ESSAY, { timeout: 20000 });
  await panel.waitForTimeout(300);
  await panel.evaluate(() => { document.querySelector("details.help").open = true; document.querySelector("main").scrollTop = 0; window.scrollTo(0, 330); });
  await page.screenshot({ path: path.join(shots, "3-page.png") });
  await panel.screenshot({ path: path.join(shots, "3-panel.png") });
  await page.close();
  await panel.close();
}
await compose(path.join(out, "screenshots/3-settings.png"), "Your speed, countdown and line breaks. Your text never leaves your browser", path.join(shots, "3-page.png"), path.join(shots, "3-panel.png"));

// ---- Promo tiles ----
const panelShot = b64(path.join(shots, "1-panel.png"));
const tile = await ctx.newPage();
await tile.setViewportSize({ width: 440, height: 280 });
await tile.setContent(`<html><body style="margin:0;width:440px;height:280px;overflow:hidden;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:linear-gradient(130deg,#14b0bb,#1b4fae);color:#fff;display:flex;flex-direction:column;justify-content:center;padding:0 36px;box-sizing:border-box">
  <div style="display:flex;align-items:center;gap:14px"><img src="${icon128}" width="64" height="64"><span style="font-size:38px;font-weight:750;letter-spacing:.3px">Typeferry</span></div>
  <div style="font-size:21px;font-weight:600;margin-top:16px;line-height:1.3">Paste blocked?<br>It types your text for you.</div>
  </body></html>`);
await tile.screenshot({ path: path.join(out, "promo/small-tile-440x280.png") });
await tile.setViewportSize({ width: 1400, height: 560 });
await tile.setContent(`<html><body style="margin:0;width:1400px;height:560px;overflow:hidden;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:linear-gradient(120deg,#14b0bb,#1b4fae);color:#fff;display:flex;align-items:center;gap:60px;padding:0 90px;box-sizing:border-box">
  <div style="flex:1">
    <div style="display:flex;align-items:center;gap:20px"><img src="${icon128}" width="96" height="96"><span style="font-size:64px;font-weight:750">Typeferry</span></div>
    <div style="font-size:34px;font-weight:600;margin-top:26px;line-height:1.25">Types your text, key by key,<br>where paste is blocked.</div>
    <div style="font-size:21px;margin-top:20px;opacity:.9">Forms, code editors, web consoles. Works offline. No data collected.</div>
  </div>
  <img src="${panelShot}" style="width:380px;height:auto;margin-top:150px;border-radius:14px 14px 0 0;box-shadow:0 20px 50px rgba(0,0,0,.35)">
  </body></html>`);
await tile.screenshot({ path: path.join(out, "promo/marquee-1400x560.png") });

// Store icon (128x128) for the listing upload
fs.copyFileSync(path.join(root, "extension/icons/icon128.png"), path.join(out, "store-icon-128.png"));

await ctx.close();
server.close();
console.log("Assets written to", out);

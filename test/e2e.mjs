// End-to-end test: loads the extension unpacked in Chromium and types into
// pages that block paste. Run: npm test   (HEADED=1 npm test to watch)
import { chromium } from "playwright";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
};

// Test build: same code, plus host access to the local test server so the test
// can start typing without a toolbar click (which automation can't perform).
function makeBuild(withHostAccess) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "typeferry-"));
  fs.cpSync(path.join(root, "extension"), dir, { recursive: true });
  if (withHostAccess) {
    const m = JSON.parse(fs.readFileSync(path.join(dir, "manifest.json"), "utf8"));
    m.host_permissions = ["http://127.0.0.1/*"];
    fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify(m, null, 2));
  }
  fs.appendFileSync(path.join(dir, "background.js"), '\nimport * as tfc from "./controller.js";\nself.__tf = tfc;\n');
  return dir;
}

function serve() {
  const server = http.createServer((req, res) => {
    const file = path.join(root, "test", decodeURIComponent(new URL(req.url, "http://x").pathname));
    if (!file.startsWith(path.join(root, "test")) || !fs.existsSync(file)) return res.writeHead(404).end();
    res.writeHead(200, { "content-type": file.endsWith(".html") ? "text/html; charset=utf-8" : "text/plain" });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((r) => server.listen(0, "127.0.0.1", () => r(server)));
}

async function launch(extDir) {
  const ctx = await chromium.launchPersistentContext("", {
    channel: "chromium",
    headless: !process.env.HEADED,
    args: [`--disable-extensions-except=${extDir}`, `--load-extension=${extDir}`],
  });
  const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent("serviceworker"));
  return { ctx, sw };
}

const FAST = { delay: 4, jitter: false, newline: "enter", tab: "tab", skipIndent: false };

async function type(sw, url, text, opts = FAST) {
  return sw.evaluate(
    async ({ url, text, opts }) => {
      // Without host access the tab's url is hidden, so fall back to the active tab.
      const [t] = (await chrome.tabs.query({ url })).concat(await chrome.tabs.query({ active: true }));
      try {
        await self.__tf.startTyping(t.id, text, opts);
        return "ok";
      } catch (e) {
        return "error: " + e.message;
      }
    },
    { url, text, opts }
  );
}
const control = (sw, url, cmd) =>
  sw.evaluate(
    async ({ url, cmd }) => {
      const [t] = await chrome.tabs.query({ url });
      const r = await chrome.scripting.executeScript({ target: { tabId: t.id, allFrames: true }, func: () => window.__typeferry && window.__typeferry.probe() });
      const f = r.find((x) => x.result && x.result.state !== "idle");
      await self.__tf.control({ tabId: t.id, frameId: f ? f.frameId : 0 }, cmd);
    },
    { url, cmd }
  );

async function waitFor(fn, ms = 8000) {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) {
    last = await fn();
    if (last.ok) return last;
    await new Promise((r) => setTimeout(r, 100));
  }
  return last;
}

const server = await serve();
const base = `http://127.0.0.1:${server.address().port}`;
const SAMPLE = 'Hello, World! 123 "quotes" <tags> & {braces} café 🚀';
const MULTI = "Line one\n\tTabbed line\nLast line.";

// ---------- 1. Plain fields on a paste-blocking page ----------
{
  const { ctx, sw } = await launch(makeBuild(true));
  const page = await ctx.newPage();
  const url = `${base}/paste-blocked.html`;
  await page.goto(url);

  await page.focus("#name");
  await page.keyboard.press("ControlOrMeta+V");
  check("page really blocks paste shortcut", /Blocked v shortcut/i.test(await page.evaluate(() => window.blockedLog())));

  await page.focus("#name");
  let r = await type(sw, url, SAMPLE);
  let got = await waitFor(async () => { const v = await page.inputValue("#name"); return { ok: v === SAMPLE, v }; });
  check("types into <input>", got.ok, got.v);

  await page.focus("#answer");
  r = await type(sw, url, MULTI);
  got = await waitFor(async () => { const v = await page.inputValue("#answer"); return { ok: v === MULTI, v: JSON.stringify(v) }; });
  check("types into <textarea> with newlines and tabs", got.ok, got.v);

  await page.focus("#rich");
  r = await type(sw, url, "Rich text\nsecond paragraph");
  got = await waitFor(async () => { const v = await page.evaluate(() => document.getElementById("rich").innerText); return { ok: v.replace(/\n+/g, "\n").trim() === "Rich text\nsecond paragraph", v: JSON.stringify(v) }; });
  check("types into contenteditable", got.ok, got.v);

  const log = await page.evaluate(() => window.blockedLog());
  check("page's paste and bulk-insert detectors never fired during typing", !/Suspicious|insertFromPaste/.test(log), log || "(log clean)");

  await page.frameLocator("#frame").locator("#inner").focus();
  r = await type(sw, url, "inside an iframe");
  got = await waitFor(async () => { const v = await page.frameLocator("#frame").locator("#inner").inputValue(); return { ok: v === "inside an iframe", v }; });
  check("types into a field inside an iframe", got.ok, got.v);

  // pause / resume / stop
  await page.fill("#answer", "");
  await page.focus("#answer");
  const long = "abcdefghij".repeat(30);
  await type(sw, url, long, { ...FAST, delay: 20 });
  await page.waitForTimeout(300);
  await control(sw, url, "pause");
  const a = (await page.inputValue("#answer")).length;
  await page.waitForTimeout(400);
  const b = (await page.inputValue("#answer")).length;
  check("pause stops typing", a > 0 && a === b, `${a} -> ${b}`);
  await control(sw, url, "resume");
  await page.waitForTimeout(300);
  const c = (await page.inputValue("#answer")).length;
  check("resume continues typing", c > b, `${b} -> ${c}`);
  await control(sw, url, "stop");
  const d = (await page.inputValue("#answer")).length;
  await page.waitForTimeout(300);
  const e = (await page.inputValue("#answer")).length;
  check("stop ends typing", d === e && e < long.length, `${d} -> ${e} of ${long.length}`);

  // Esc on the page stops
  await page.fill("#answer", "");
  await page.focus("#answer");
  await type(sw, url, long, { ...FAST, delay: 20 });
  await page.waitForTimeout(250);
  await page.keyboard.press("Escape");
  const f1 = (await page.inputValue("#answer")).length;
  await page.waitForTimeout(300);
  const f2 = (await page.inputValue("#answer")).length;
  check("Esc on the page stops typing", f1 === f2 && f2 < long.length, `${f1} -> ${f2}`);

  // Clicking out of the field pauses instead of typing elsewhere
  await page.fill("#name", "");
  await page.fill("#answer", "");
  await page.focus("#answer");
  await type(sw, url, long, { ...FAST, delay: 20 });
  await page.waitForTimeout(250);
  await page.focus("#name");
  await page.waitForTimeout(300);
  check("leaving the field pauses (nothing typed into the other field)", (await page.inputValue("#name")) === "");

  // no field focused
  await page.evaluate(() => document.activeElement.blur());
  r = await type(sw, url, "x");
  check("clear error when no field is focused", /No text field/.test(r), r);
  await ctx.close();
}

// ---------- 2. Code and rich-text editors ----------
{
  const { ctx, sw } = await launch(makeBuild(true));
  const page = await ctx.newPage();
  const url = `${base}/editors.html`;
  await page.goto(url);
  await page.waitForFunction(() => window.cm && window.monacoEd && window.quill, null, { timeout: 30000 });
  const CODE = "function add(a, b) {\n  if (a) {\n    return [a, b];\n  }\n  return \"none\";\n}";

  await page.click("#cm .cm-content");
  await type(sw, url, CODE);
  let got = await waitFor(async () => { const v = await page.evaluate(() => window.cm.state.doc.toString()); return { ok: v === CODE, v: JSON.stringify(v) }; });
  check("CodeMirror 6 (auto-indent + bracket closing)", got.ok, got.v);

  await page.click("#monaco .view-lines");
  await type(sw, url, CODE);
  got = await waitFor(async () => { const v = await page.evaluate(() => window.monacoEd.getValue()); return { ok: v === CODE, v: JSON.stringify(v) }; });
  check("Monaco (auto-indent + bracket closing)", got.ok, got.v);

  await page.click("#quill .ql-editor");
  await type(sw, url, "Quill line one\nQuill line two");
  got = await waitFor(async () => { const v = await page.evaluate(() => window.quill.getText()); return { ok: v === "Quill line one\nQuill line two\n", v: JSON.stringify(v) }; });
  check("Quill rich-text editor", got.ok, got.v);
  await ctx.close();
}

// ---------- 3. Store build (activeTab only): no access until the user invokes it ----------
{
  const { ctx, sw } = await launch(makeBuild(false));
  const page = await ctx.newPage();
  const url = `${base}/paste-blocked.html`;
  await page.goto(url);
  await page.focus("#name");
  const r = await type(sw, url, "x");
  check("store build has no site access until the toolbar icon or shortcut is used", /can't reach this tab/.test(r), r);
  await ctx.close();
}

server.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);

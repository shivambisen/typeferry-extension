// Real user flow with the store build (activeTab only, no host permissions):
// toolbar icon click -> side panel opens -> Start -> text typed into a paste-blocked page.
// Uses the DevTools Extensions.triggerAction method to stand in for a real toolbar click.
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ext = path.join(root, "extension");
const server = http.createServer((req, res) => {
  const f = path.join(root, "test", new URL(req.url, "http://x").pathname);
  if (!fs.existsSync(f)) return res.writeHead(404).end();
  res.writeHead(200, { "content-type": "text/html" });
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const url = `http://127.0.0.1:${server.address().port}/paste-blocked.html`;

const ctx = await chromium.launchPersistentContext("", {
  channel: "chromium",
  headless: !process.env.HEADED,
  args: ["--enable-unsafe-extension-debugging", "--remote-debugging-port=9339"],
  ignoreDefaultArgs: ["--disable-extensions"],
});
const browser = ctx.browser();
const bs = await browser.newBrowserCDPSession();
const { id: extId } = await bs.send("Extensions.loadUnpacked", { path: ext });
const targets = async () => (await bs.send("Target.getTargets")).targetInfos;
let sw;
for (let i = 0; i < 50 && !sw; i++) {
  sw = (await targets()).find((t) => t.type === "service_worker" && t.url.endsWith("/background.js"));
  if (!sw) await new Promise((r) => setTimeout(r, 100));
}

const page = await ctx.newPage();
await page.goto(url);
await page.type("#name", "Alex Morgan");
await page.focus("#answer");
const TEXT = "Typed by the real side panel flow.\nSecond line, with \"quotes\" & symbols {}[]().";

let ok = true;
const check = (name, pass, detail = "") => { ok &&= pass; console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`); };

const tabs = (await bs.send("Target.getTargets", { filter: [{ type: "tab" }] })).targetInfos;
const pageTarget = tabs.find((t) => t.url === url);
await bs.send("Extensions.triggerAction", { id: extId, targetId: pageTarget.targetId });

let panelTarget;
for (let i = 0; i < 50 && !panelTarget; i++) {
  panelTarget = (await targets()).find((t) => t.url.endsWith("/sidepanel.html"));
  if (!panelTarget) await new Promise((r) => setTimeout(r, 100));
}
check("toolbar click opens the side panel", !!panelTarget, panelTarget && panelTarget.type);

// Drive the side panel like a user (over a raw DevTools socket, since Playwright
// doesn't attach to side panels): type the text, countdown off, fast speed, Start.
const list = await (await fetch("http://127.0.0.1:9339/json/list")).json();
const entry = list.find((t) => t.url.endsWith("/sidepanel.html"));
const ws = new WebSocket(entry.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r, { once: true }));
let seq = 0;
const evalPanel = (expression) =>
  new Promise((resolve) => {
    const id = ++seq;
    const onMsg = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id !== id) return;
      ws.removeEventListener("message", onMsg);
      resolve(m.result && m.result.result ? m.result.result.value : m);
    };
    ws.addEventListener("message", onMsg);
    ws.send(JSON.stringify({ id, method: "Runtime.evaluate", params: { expression, awaitPromise: true, returnByValue: true } }));
  });
await new Promise((r) => setTimeout(r, 500));
await evalPanel(`(() => {
  const t = document.getElementById("text"); t.value = ${JSON.stringify(TEXT)}; t.dispatchEvent(new Event("input"));
  const c = document.getElementById("countdown"); c.value = "0"; c.dispatchEvent(new Event("change"));
  const s = document.getElementById("speed"); s.value = 95; s.dispatchEvent(new Event("input"));
})()`);
await new Promise((r) => setTimeout(r, 400));
await evalPanel(`document.getElementById("start").click()`);

const end = Date.now() + 10000;
let v = "";
while (Date.now() < end) {
  v = await page.inputValue("#answer");
  if (v === TEXT) break;
  await new Promise((r) => setTimeout(r, 150));
}
check("Start in the side panel types into the paste-blocked page (activeTab grant)", v === TEXT, JSON.stringify(v));
const log = await page.evaluate(() => window.blockedLog());
await new Promise((r) => setTimeout(r, 300));
const msg = await evalPanel(`document.getElementById("msg").textContent`);
check("panel shows Done", /Done\. Typed/.test(msg), msg);

// A second tab where the icon was never clicked: Start must explain what to do, not fail silently.
const page2 = await ctx.newPage();
await page2.goto(url);
await page2.bringToFront();
await page2.focus("#name");
await evalPanel(`document.getElementById("start").click()`);
await new Promise((r) => setTimeout(r, 800));
const msg2 = await evalPanel(`document.getElementById("msg").textContent`);
check("other tab without a click gets a clear 'click the icon' message", /Click the Typeferry icon/.test(msg2), msg2);
check("nothing typed into the tab without permission", (await page2.inputValue("#name")) === "");
ws.close();
check("page's paste/bulk detectors did not fire", !/Suspicious|Paste/i.test(log), log || "(clean)");

await ctx.close();
server.close();
process.exit(ok ? 0 : 1);

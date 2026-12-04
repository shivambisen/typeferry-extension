import { DEFAULTS, loadSettings, startTyping, control, optionsFrom } from "./controller.js";

const $ = (id) => document.getElementById(id);
const els = {
  text: $("text"), count: $("count"), start: $("start"), pause: $("pause"), stop: $("stop"),
  status: $("status"), msg: $("msg"), fill: $("fill"), speed: $("speed"), speedLabel: $("speedLabel"),
  jitter: $("jitter"), countdown: $("countdown"), newline: $("newline"), tab: $("tab"),
};

// Slider 0..100 maps to 400 ms .. 8 ms per character (log scale).
const SLOW = 400, FAST = 8;
const sliderToDelay = (v) => Math.round(SLOW * Math.pow(FAST / SLOW, v / 100));
const delayToSlider = (d) => Math.round((Math.log(d / SLOW) / Math.log(FAST / SLOW)) * 100);

let settings = { ...DEFAULTS };
let job = null; // { tabId, frameId }
let phase = "idle"; // idle | countdown | typing | paused
let countdownTimer = null;

function setMsg(text, isError) {
  els.msg.textContent = text;
  els.status.classList.toggle("error", !!isError);
}
function setPhase(p) {
  phase = p;
  els.start.disabled = p === "countdown" || p === "typing" || p === "paused";
  els.pause.disabled = !(p === "typing" || p === "paused");
  els.pause.textContent = p === "paused" ? "Resume" : "Pause";
  els.stop.disabled = p === "idle";
}
function setProgress(typed, total) {
  els.fill.style.width = total ? `${Math.min(100, (typed / total) * 100)}%` : "0";
}
function renderSpeed() {
  const d = sliderToDelay(Number(els.speed.value));
  const wpm = Math.round(12000 / d);
  els.speedLabel.textContent = `${d} ms per character · about ${wpm} words/min`;
}
function renderCount() {
  const n = Array.from(els.text.value).length;
  els.count.textContent = `${n.toLocaleString()} character${n === 1 ? "" : "s"}`;
}

let saveTimer = null;
function save(partial) {
  Object.assign(settings, partial);
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => chrome.storage.local.set(settings), 250);
}

async function init() {
  settings = await loadSettings();
  els.text.value = settings.text;
  els.speed.value = delayToSlider(settings.delay);
  els.jitter.checked = settings.jitter;
  els.countdown.value = String(settings.countdown);
  els.newline.value = settings.newline;
  els.tab.value = settings.tab;
  renderSpeed();
  renderCount();
  setPhase("idle");
  try {
    const cmds = await chrome.commands.getAll();
    const c = cmds.find((x) => x.name === "type-text");
    $("sc").textContent = c && c.shortcut ? c.shortcut : "not set";
  } catch (_) {}
}

els.text.addEventListener("input", () => { renderCount(); save({ text: els.text.value }); });
els.speed.addEventListener("input", () => { renderSpeed(); save({ delay: sliderToDelay(Number(els.speed.value)) }); });
els.jitter.addEventListener("change", () => save({ jitter: els.jitter.checked }));
els.countdown.addEventListener("change", () => save({ countdown: Number(els.countdown.value) }));
els.newline.addEventListener("change", () => save({ newline: els.newline.value }));
els.tab.addEventListener("change", () => save({ tab: els.tab.value }));

async function activeTabId() {
  const win = await chrome.windows.getCurrent();
  const [tab] = await chrome.tabs.query({ active: true, windowId: win.id });
  if (!tab) throw new Error("No active tab found.");
  return tab.id;
}

async function begin() {
  setPhase("typing");
  setProgress(0, 1);
  try {
    const tabId = await activeTabId();
    job = await startTyping(tabId, els.text.value, optionsFrom(settings));
  } catch (e) {
    setPhase("idle");
    setMsg(e.message, true);
  }
}

els.start.addEventListener("click", () => {
  if (!els.text.value) {
    setMsg("Paste or type the text you want Typeferry to type first.", true);
    els.text.focus();
    return;
  }
  let left = Number(settings.countdown) || 0;
  if (!left) return begin();
  setPhase("countdown");
  setProgress(0, 1);
  const show = () => {
    els.msg.innerHTML = "";
    const n = document.createElement("span");
    n.className = "countdown-num";
    n.textContent = String(left);
    els.msg.append(n, " Click into the field on the page now…");
    els.status.classList.remove("error");
  };
  show();
  countdownTimer = setInterval(() => {
    left -= 1;
    if (left <= 0) {
      clearInterval(countdownTimer);
      countdownTimer = null;
      begin();
    } else show();
  }, 1000);
});

els.pause.addEventListener("click", async () => {
  try {
    await control(job, phase === "paused" ? "resume" : "pause");
  } catch (e) {
    setMsg(e.message, true);
  }
});

els.stop.addEventListener("click", async () => {
  if (countdownTimer) {
    clearInterval(countdownTimer);
    countdownTimer = null;
    setPhase("idle");
    setMsg("Cancelled.");
    return;
  }
  try {
    await control(job, "stop");
  } catch (e) {
    setPhase("idle");
    setMsg(e.message, true);
  }
});

chrome.runtime.onMessage.addListener((m, sender) => {
  if (!m || !m.tf) return;
  if (m.tf === "error") {
    setMsg(m.message, true);
    return;
  }
  if (m.tf !== "progress") return;
  if (sender.tab) job = { tabId: sender.tab.id, frameId: sender.frameId };
  setProgress(m.typed, m.total);
  const left = (m.total - m.typed).toLocaleString();
  switch (m.state) {
    case "typing":
      setPhase("typing");
      setMsg(`Typing… ${m.typed.toLocaleString()} of ${m.total.toLocaleString()} (${left} left). Press Esc on the page to stop.`);
      break;
    case "paused":
      setPhase("paused");
      setMsg(m.reason && m.reason !== "paused" ? m.reason : `Paused at ${m.typed.toLocaleString()} of ${m.total.toLocaleString()}.`, m.reason && m.reason !== "paused");
      break;
    case "done":
      setPhase("idle");
      setMsg(`Done. Typed ${m.total.toLocaleString()} characters.`);
      break;
    case "stopped":
      setPhase("idle");
      setMsg(`Stopped after ${m.typed.toLocaleString()} of ${m.total.toLocaleString()} characters.`);
      break;
    default:
      setPhase("idle");
      if (m.reason) setMsg(m.reason, true);
  }
});

init();

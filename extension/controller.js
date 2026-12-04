// Shared by the side panel and the service worker: finds the focused field
// in the tab (including inside iframes) and drives the typing engine there.

export const DEFAULTS = {
  text: "",
  delay: 60, // ms per character
  jitter: true, // human-like rhythm
  countdown: 3, // seconds, 0 = off
  newline: "enter", // enter | soft | space | skip
  tab: "tab", // tab | 2 | 4 | skip
};

export async function loadSettings() {
  const stored = await chrome.storage.local.get(DEFAULTS);
  return { ...DEFAULTS, ...stored };
}

function friendly(err) {
  const msg = String(err && err.message ? err.message : err);
  if (/Cannot access|cannot be scripted|chrome:\/\/|extensions gallery|Missing host permission|permission/i.test(msg)) {
    return new Error(
      "Typeferry can't reach this tab yet. Click the Typeferry icon in the toolbar while this tab is open " +
        "(or press the shortcut), then try again. Browser pages like chrome:// and the Web Store can't be typed into."
    );
  }
  if (/No tab with id|No frame/i.test(msg)) return new Error("That tab is gone. Switch to the page you want and try again.");
  return new Error(msg);
}

async function inject(tabId) {
  try {
    await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, files: ["typer.js"] });
  } catch (e) {
    throw friendly(e);
  }
}

async function probeAll(tabId) {
  const results = await chrome.scripting.executeScript({
    target: { tabId, allFrames: true },
    func: () => (window.__typeferry ? window.__typeferry.probe() : null),
  });
  return results.filter((r) => r && r.result);
}

/** Starts typing `text` into the focused field of tab `tabId`. Returns the job {tabId, frameId}. */
export async function startTyping(tabId, text, opts) {
  if (!text) throw new Error("Paste or type the text you want Typeferry to type first.");
  await inject(tabId);
  const probes = await probeAll(tabId);
  const editable = probes.filter((r) => r.result.editable);
  if (!editable.length) {
    throw new Error("No text field is selected on the page. Click into the field where the text should go, then start again.");
  }
  const pick = editable.find((r) => r.frameId === 0) || editable.sort((a, b) => b.result.focusedAt - a.result.focusedAt)[0];
  await chrome.scripting.executeScript({
    target: { tabId, frameIds: [pick.frameId] },
    func: (t, o) => window.__typeferry.start(t, o),
    args: [text, opts],
  });
  return { tabId, frameId: pick.frameId };
}

/** Sends pause | resume | stop to a running job. */
export async function control(job, cmd) {
  if (!job) return;
  try {
    await chrome.scripting.executeScript({
      target: { tabId: job.tabId, frameIds: [job.frameId] },
      func: (c) => window.__typeferry && window.__typeferry[c](),
      args: [cmd],
    });
  } catch (e) {
    throw friendly(e);
  }
}

/** Keyboard shortcut: start if idle, otherwise toggle pause/resume. */
export async function shortcut(tabId) {
  await inject(tabId);
  const probes = await probeAll(tabId);
  const busy = probes.find((r) => r.result.state === "typing" || r.result.state === "paused");
  if (busy) {
    const job = { tabId, frameId: busy.frameId };
    await control(job, busy.result.state === "typing" ? "pause" : "resume");
    return job;
  }
  const s = await loadSettings();
  return startTyping(tabId, s.text, optionsFrom(s));
}

export function optionsFrom(s) {
  return { delay: Number(s.delay), jitter: !!s.jitter, newline: s.newline, tab: s.tab };
}

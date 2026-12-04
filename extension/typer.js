// Typeferry typing engine. Injected on demand (activeTab + scripting) into the
// tab the user chose. It types into whichever field has focus, one character
// at a time, the way a keyboard would: keydown -> keypress -> beforeinput/input
// (via the browser's own editing command) -> keyup.
(() => {
  const VERSION = 1;
  const prev = window.__typeferry;
  if (prev && prev.v === VERSION && prev.alive()) return;
  if (prev && prev.stop) {
    try { prev.stop(); } catch (_) {}
  }

  let focusedAt = 0;
  document.addEventListener("focusin", () => { focusedAt = Date.now(); }, true);

  const S = {
    state: "idle", // idle | countdown | typing | paused | done | stopped
    chars: [],
    i: 0,
    opts: null,
    target: null,
    timer: null,
    lastReport: 0,
    pending: null,
  };

  // ---------- helpers ----------
  function deepActive(root) {
    let el = root.activeElement;
    while (el && el.shadowRoot && el.shadowRoot.activeElement) el = el.shadowRoot.activeElement;
    return el;
  }

  const TEXT_INPUTS = new Set(["text", "search", "email", "url", "tel", "password", "number", ""]);
  function isEditable(el) {
    if (!el || el === document.body && !document.body.isContentEditable) return false;
    if (el.tagName === "TEXTAREA") return !el.readOnly && !el.disabled;
    if (el.tagName === "INPUT") return TEXT_INPUTS.has((el.getAttribute("type") || "text").toLowerCase()) && !el.readOnly && !el.disabled;
    return !!el.isContentEditable;
  }
  const isPlainField = (el) => el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA");

  function report(extra) {
    const now = Date.now();
    if (!extra && now - S.lastReport < 80 && S.i < S.chars.length) return;
    S.lastReport = now;
    try {
      chrome.runtime
        .sendMessage({ tf: "progress", state: S.state, typed: S.i, total: S.chars.length, ...(extra || {}) })
        .catch(() => {});
    } catch (_) {}
  }

  function keyInfo(ch) {
    const map = {
      "\n": { key: "Enter", code: "Enter", keyCode: 13 },
      "\t": { key: "Tab", code: "Tab", keyCode: 9 },
      " ": { key: " ", code: "Space", keyCode: 32 },
    };
    if (map[ch]) return map[ch];
    const up = ch.toUpperCase();
    if (/^[a-z]$/i.test(ch)) return { key: ch, code: "Key" + up, keyCode: up.charCodeAt(0), shiftKey: ch !== ch.toLowerCase() };
    if (/^[0-9]$/.test(ch)) return { key: ch, code: "Digit" + ch, keyCode: ch.charCodeAt(0) };
    return { key: ch, code: "", keyCode: 0, shiftKey: /[~!@#$%^&*()_+{}|:"<>?A-Z]/.test(ch) };
  }

  function fireKey(el, type, info, extra) {
    const ev = new KeyboardEvent(type, {
      key: info.key,
      code: info.code,
      keyCode: info.keyCode,
      which: info.keyCode,
      charCode: type === "keypress" ? (info.key.length === 1 ? info.key.charCodeAt(0) : info.keyCode) : 0,
      shiftKey: !!(info.shiftKey || (extra && extra.shiftKey)),
      bubbles: true,
      cancelable: true,
      composed: true,
      view: window,
    });
    return el.dispatchEvent(ev); // false if the page called preventDefault
  }

  // Insert text at the caret using the browser's editing command so the page
  // sees genuine beforeinput/input events (inputType "insertText", not a paste).
  function insertText(el, text) {
    if (document.execCommand("insertText", false, text)) return;
    if (isPlainField(el)) {
      const before = new InputEvent("beforeinput", { inputType: "insertText", data: text, bubbles: true, cancelable: true, composed: true });
      if (!el.dispatchEvent(before)) return;
      let start = el.value.length, end = start;
      try { start = el.selectionStart ?? start; end = el.selectionEnd ?? start; } catch (_) {}
      const proto = el.tagName === "INPUT" ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, "value").set;
      setter.call(el, el.value.slice(0, start) + text + el.value.slice(end));
      try { el.setSelectionRange(start + text.length, start + text.length); } catch (_) {}
      el.dispatchEvent(new InputEvent("input", { inputType: "insertText", data: text, bubbles: true, composed: true }));
      return;
    }
    const sel = (el.getRootNode && el.getRootNode().getSelection ? el.getRootNode() : document).getSelection();
    if (!sel || !sel.rangeCount) return;
    const range = sel.getRangeAt(0);
    range.deleteContents();
    const node = document.createTextNode(text);
    range.insertNode(node);
    range.setStartAfter(node);
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
    el.dispatchEvent(new InputEvent("input", { inputType: "insertText", data: text, bubbles: true, composed: true }));
  }

  // What the caret sees: content length, the character right after it, and
  // the text between the start of the current line and the caret.
  function caretInfo(el) {
    if (isPlainField(el)) {
      const v = el.value;
      let p = null;
      try { p = el.selectionEnd; } catch (_) {}
      if (p == null) p = v.length;
      return { len: v.length, after: v[p] || "", lineBefore: v.slice(v.lastIndexOf("\n", p - 1) + 1, p) };
    }
    const root = el.getRootNode && el.getRootNode().getSelection ? el.getRootNode() : document;
    const sel = root.getSelection();
    const len = el.textContent.length;
    if (!sel || !sel.rangeCount) return { len, after: "", lineBefore: "" };
    const r = sel.getRangeAt(0);
    const n = r.endContainer;
    const host = n.nodeType === 3 ? n.parentElement : n;
    const block = host && host.closest(".cm-line, .ace_line, p, li, pre, h1, h2, h3, h4, h5, h6, div");
    const scope = block && el.contains(block) ? block : el;
    let after = "";
    if (n.nodeType === 3 && r.endOffset < n.data.length) after = n.data[r.endOffset];
    else {
      const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
      let start = n.nodeType === 3 ? n : n.childNodes[r.endOffset] || null;
      if (start && start.nodeType !== 3) {
        walker.currentNode = start;
        const t = start.textContent;
        if (t) after = t[0];
      } else if (start) {
        walker.currentNode = start;
        let t;
        while ((t = walker.nextNode()) && !t.data) {}
        if (t) after = t.data[0];
      }
    }
    let lineBefore = "";
    try {
      const lr = document.createRange();
      lr.setStart(scope, 0);
      lr.setEnd(r.endContainer, r.endOffset);
      lineBefore = lr.toString();
    } catch (_) {}
    return { len, after, lineBefore };
  }

  function pressDelete(el) {
    const info = { key: "Delete", code: "Delete", keyCode: 46 };
    if (fireKey(el, "keydown", info)) document.execCommand("forwardDelete", false, null);
    fireKey(el, "keyup", info);
  }

  const CLOSERS = { "(": ")", "[": "]", "{": "}", '"': '"', "'": "'", "`": "`" };

  function lineBreak(el, soft) {
    if (isPlainField(el)) {
      if (el.tagName === "TEXTAREA") insertText(el, "\n");
      return; // single-line inputs have nowhere to put a line break
    }
    const cmd = soft ? "insertLineBreak" : "insertParagraph";
    if (!document.execCommand(cmd, false, null)) insertText(el, "\n");
  }

  // One "keystroke". Like a real keyboard, if the page handles the keydown
  // itself (preventDefault), the browser's default insertion is skipped.
  function typeChar(el, ch) {
    const o = S.opts;
    if (ch === "\n") {
      if (o.newline === "skip") return;
      if (o.newline === "space") return typeChar(el, " ");
      const soft = o.newline === "soft";
      const info = keyInfo("\n");
      const ok = fireKey(el, "keydown", info, { shiftKey: soft });
      if (ok && fireKey(el, "keypress", info, { shiftKey: soft })) lineBreak(el, soft);
      fireKey(el, "keyup", info, { shiftKey: soft });
      if (!soft) S.pending = { type: "break" };
      return;
    }
    if (ch === "\t") {
      if (o.tab === "skip") return;
      if (o.tab === "2" || o.tab === "4") {
        for (let k = 0; k < Number(o.tab); k++) typeChar(el, " ");
        return;
      }
      const info = keyInfo("\t");
      if (fireKey(el, "keydown", info)) insertText(el, "\t");
      fireKey(el, "keyup", info);
      return;
    }
    const closer = CLOSERS[ch];
    const before = closer ? caretInfo(el) : null;
    const info = keyInfo(ch);
    if (fireKey(el, "keydown", info) && fireKey(el, "keypress", info)) insertText(el, ch);
    fireKey(el, "keyup", info);
    if (closer) S.pending = { type: "closer", closer, len: before.len };
  }

  // Code editors react to some keystrokes on their own, and some (CodeMirror)
  // apply edits a moment later. So the effects of the previous keystroke are
  // checked just before the next one, to keep the text exactly as given:
  //  - an auto-closed bracket or quote is removed (the text has its own closer);
  //  - auto-indentation on a new line is cleared (the text has its own indent).
  function settle(el) {
    const p = S.pending;
    S.pending = null;
    if (!p) return;
    const now = caretInfo(el);
    if (p.type === "closer") {
      if (now.len - p.len === 2 && now.after === p.closer) pressDelete(el);
    } else if (p.type === "break") {
      const ws = now.lineBefore;
      if (ws && /^[ \t]+$/.test(ws) && ws.length <= 200) {
        for (let k = 0; k < ws.length; k++) document.execCommand("delete", false, null);
      }
    }
  }

  function nextDelay(ch) {
    const base = Math.max(0, Number(S.opts.delay) || 0);
    if (!S.opts.jitter) return base;
    let d = base * (0.55 + Math.random() * 0.9);
    if (ch === " " && Math.random() < 0.12) d += base * 1.5;
    if (/[.,;:!?\n]/.test(ch)) d += base * (0.8 + Math.random());
    return Math.round(d);
  }

  function tick() {
    S.timer = null;
    if (S.state !== "typing") return;
    if (S.i >= S.chars.length) {
      if (S.pending && S.pending.type === "closer" && S.target) settle(S.target);
      S.state = "done";
      report({ reason: "done" });
      return;
    }
    const el = S.target;
    if (!el || !el.isConnected) {
      S.state = "paused";
      report({ reason: "The field disappeared from the page. Click into a field and press Resume." });
      return;
    }
    if (deepActive(document) !== el) {
      S.state = "paused";
      report({ reason: "Paused because the cursor left the field. Click back into a field and press Resume." });
      return;
    }
    const ch = S.chars[S.i];
    try {
      settle(el);
      typeChar(el, ch);
    } catch (e) {
      S.state = "paused";
      report({ reason: "Paused: " + e.message });
      return;
    }
    S.i++;
    report();
    S.timer = setTimeout(tick, S.i < S.chars.length ? nextDelay(ch) : 0);
  }

  function prepare(text) {
    return Array.from(String(text).replace(/\r\n?/g, "\n"));
  }

  function pickTarget() {
    const el = deepActive(document);
    if (isEditable(el)) return el;
    if (S.target && S.target.isConnected && isEditable(S.target)) return S.target;
    return null;
  }

  function onKey(e) {
    if (e.isTrusted && e.key === "Escape" && (S.state === "typing" || S.state === "paused")) api.stop();
  }
  window.addEventListener("keydown", onKey, true);

  const api = {
    v: VERSION,
    alive() {
      try { return !!chrome.runtime.id; } catch (_) { return false; }
    },
    probe() {
      const el = deepActive(document);
      return { editable: isEditable(el), focusedAt, state: S.state, top: window === window.top };
    },
    start(text, opts) {
      api.stop(true);
      const el = pickTarget();
      if (!el) {
        report({ state: "idle", reason: "No text field is selected. Click into a field first." });
        return false;
      }
      S.opts = opts;
      S.chars = prepare(text);
      S.i = 0;
      S.pending = null;
      S.target = el;
      el.focus();
      S.state = "typing";
      report({ reason: "started" });
      tick();
      return true;
    },
    pause() {
      if (S.state !== "typing") return;
      clearTimeout(S.timer);
      S.timer = null;
      S.state = "paused";
      report({ reason: "paused" });
    },
    resume() {
      if (S.state !== "paused") return;
      const el = pickTarget();
      if (!el) {
        report({ reason: "No text field is selected. Click into a field, then press Resume." });
        return;
      }
      S.target = el;
      el.focus();
      S.state = "typing";
      report({ reason: "resumed" });
      tick();
    },
    stop(silent) {
      clearTimeout(S.timer);
      S.timer = null;
      const wasActive = S.state === "typing" || S.state === "paused";
      if (wasActive) S.state = "stopped";
      if (wasActive && !silent) report({ reason: "stopped" });
    },
  };
  window.__typeferry = api;
})();

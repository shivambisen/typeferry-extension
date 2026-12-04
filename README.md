# Typeferry

A Chrome extension (Manifest V3) that types your text into a web page one keystroke at a time, for sites that block copy-paste.

- Paste the text into the side panel, click into a field on the page, and press **Start typing**. Or press **Alt+Shift+T** while you're in the field.
- Works in inputs, text areas, contenteditable areas, rich-text editors (Quill and similar) and code editors (Monaco, CodeMirror 6). In code editors it undoes the editor's auto-indent and auto-closed brackets, so the text comes out exactly as written.
- Start, pause/resume and stop. Press Esc on the page to stop. Typing pauses if the cursor leaves the field.
- Speed control with an optional human-like rhythm, plus a countdown, and settings for how line breaks and tabs are typed.
- Permissions: `activeTab`, `scripting`, `sidePanel`, `storage`. No host permissions, no network requests, no data collected.

## How it types

When you start, Typeferry injects `typer.js` into the active tab, which it can do because you clicked its icon or pressed its shortcut on that tab. The script finds the focused field, including fields inside same-site iframes. For each character it fires `keydown` and `keypress`, then inserts the character with the browser's own `insertText` editing command, then fires `keyup`. The page therefore sees ordinary `beforeinput`/`input` events of type `insertText`, never a paste. If the page handles a keydown itself, as editors do for Enter, the default insertion is skipped, just as with a real keyboard.

## Layout

```
extension/      the extension (this folder is what gets zipped)
  manifest.json
  background.js   toolbar click -> side panel; keyboard shortcut
  controller.js   finds the focused frame/field and drives the engine
  typer.js        typing engine injected into the page
  sidepanel.*     the UI
  icons/          16, 32, 48, 128 px
store/          Chrome Web Store listing text, screenshots, promo tiles, privacy policy
design/         icon sources (SVG) and the asset renderer
test/           paste-blocking test pages and end-to-end tests
scripts/        packaging
```

## Develop

```bash
npm install          # Playwright, for tests and asset rendering
npm test             # loads the extension unpacked in Chromium and types into paste-blocked pages and editors
npm run assets       # re-renders store screenshots and promo tiles
npm run package      # builds dist/typeferry-<version>.zip
```

`test/e2e.mjs` covers the typing engine on every field type, including CodeMirror, Monaco and Quill loaded from a CDN. `test/real-flow.mjs` covers the shipped build as a user would use it: toolbar click, side panel opens, Start, text typed. It runs with no extra permissions.

See [PUBLISHING.md](PUBLISHING.md) to publish.

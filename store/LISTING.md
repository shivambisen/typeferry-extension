# Chrome Web Store listing: Typeferry

Copy each field into the Chrome Web Store Developer Dashboard.

## Store listing tab

**Name** (taken from the manifest): `Typeferry – Type Where Paste Is Blocked`

**Summary / short description** (taken from the manifest, 132 characters max):

> Types your text into any field, keystroke by keystroke, on sites that block copy-paste. Works offline; nothing leaves your browser.

**Category:** Tools. If the dashboard shows the newer categories, pick **Productivity → Tools**.

**Language:** English

**Description** (detailed):

```
Some websites won't let you paste. Long account numbers, addresses, reference codes, notes you've already written: you're stuck retyping them by hand, and every typo costs you time.

Typeferry types the text for you. Paste your text into the Typeferry side panel, click into the field on the page, and press Start. Typeferry enters it one character at a time, like a keyboard would, so it works even where paste is switched off.

WHAT IT TYPES INTO
• Normal text boxes and text areas
• Rich-text fields (contenteditable areas and editors such as Quill)
• Code editors such as Monaco (VS Code for the web) and CodeMirror. Typeferry undoes the editor's auto-indent and auto-closed brackets, so your code comes out exactly as written.
• Fields inside embedded frames on the same site

CONTROLS
• Start, pause, resume and stop. Press Esc on the page to stop at any time.
• Typing speed from slow and steady to very fast, with an optional human-like rhythm
• Optional 3, 5 or 10 second countdown, so you can click into the right spot first
• Choose how line breaks are typed: Enter, Shift+Enter, a space, or left out
• Choose how tabs are typed: a tab character, 2 or 4 spaces, or left out
• Keyboard shortcut (Alt+Shift+T by default) to type without leaving the page. Press it again to pause or resume.
• Typing pauses on its own if you click out of the field, so it never types into the wrong place.

PRIVATE BY DESIGN
• No data collection, no analytics, no accounts, no network requests
• Your text and settings are saved only in your own browser
• Minimal permissions: Typeferry can only type into a tab after you click its icon or press its shortcut there. It cannot see your other tabs or sites.

HOW TO USE
1. Click the Typeferry icon in the toolbar to open the side panel.
2. Paste or write your text in the panel.
3. Click into the field on the page where the text should go.
4. Press Start typing. Watch the progress bar, and pause or stop whenever you like.

Note: Typeferry can't type into Chrome's own pages (chrome://) or the Chrome Web Store. Please respect the rules of the sites you use it on.
```

**Graphic assets:**

| Field | File |
|---|---|
| Store icon (128×128) | `store/store-icon-128.png` |
| Screenshots (1280×800) | `store/screenshots/1-paste-blocked.png`, `2-code-editors.png`, `3-settings.png` |
| Small promo tile (440×280) | `store/promo/small-tile-440x280.png` |
| Marquee promo tile (1400×560, optional) | `store/promo/marquee-1400x560.png` |

**Official URL:** none. **Homepage URL:** optional; the GitHub repo works if there is one. **Support URL:** optional, for example the repo's Issues page or a support email.

## Privacy practices tab

**Single purpose description:**

```
Typeferry types text that the user provides into the field they have selected on the current web page, one character at a time, for sites where pasting is blocked.
```

**Permission justifications:**

| Permission | Justification to paste |
|---|---|
| `activeTab` | Typeferry types only into the tab where the user clicked its toolbar icon or pressed its keyboard shortcut. activeTab gives it temporary access to that one tab, so it needs no access to any website in advance. |
| `scripting` | Used to inject Typeferry's bundled typing script into the active tab, after the user invokes it, so it can type the user's text into the field they selected, and to pause or stop it. No remote code is used. |
| `sidePanel` | Typeferry's controls (the text to type, Start/Pause/Stop, speed and options) are shown in Chrome's side panel, so they stay open while the user clicks into the page. |
| `storage` | Saves the user's text and settings (speed, countdown, line-break and tab handling) locally with chrome.storage.local so they are kept between sessions. Nothing is synced or sent anywhere. |

**Host permissions:** none requested.

**Are you using remote code?** No, I am not using remote code. All JavaScript is included in the package.

**Data usage:** tick **none** of the data categories. Typeferry does not collect personally identifiable information, health, financial, authentication, personal communications, location, web history, user activity or website content.

Tick all three certifications:
- I do not sell or transfer user data to third parties, outside of the approved use cases
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose
- I do not use or transfer user data to determine creditworthiness or for lending purposes

**Privacy policy URL:** the public URL where `store/privacy-policy.html` is hosted (see PUBLISHING.md).

## Distribution tab

- Visibility: **Public**
- Regions: **All regions**
- Pricing: Free (no in-app payments)

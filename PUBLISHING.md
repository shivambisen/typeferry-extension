# Publishing Typeferry to the Chrome Web Store

Everything to upload is in this repo:

| What | Where |
|---|---|
| Extension package | `dist/typeferry-1.0.0.zip` (rebuild with `npm run package`) |
| Listing text, category, permission justifications, privacy answers | `store/LISTING.md` |
| Store icon | `store/store-icon-128.png` |
| Screenshots (1280×800) | `store/screenshots/` |
| Promo tiles | `store/promo/small-tile-440x280.png`, `store/promo/marquee-1400x560.png` |
| Privacy policy page | `store/privacy-policy.html` (needs a public URL, see step 2) |

## 1. Try it yourself first (2 minutes)

1. Open `chrome://extensions` and turn on **Developer mode** (top right).
2. Click **Load unpacked** and pick the `extension/` folder.
3. Pin Typeferry from the puzzle-piece menu. Open any page with a text box, click the Typeferry icon, paste some text into the panel, click into the text box, and press **Start typing**.

## 2. Host the privacy policy

The dashboard asks for a privacy policy URL. Any public URL serving `store/privacy-policy.html` works, for example:

- **GitHub Pages:** push this repo to GitHub, then in Settings → Pages serve from the `main` branch. The URL will be `https://<user>.github.io/<repo>/store/privacy-policy.html`.
- **Vercel / Netlify:** deploy the `store/` folder as a static site.
- **Google Sites or a Google Doc** published to the web, with the same text.

## 3. Register as a Chrome Web Store developer (one time, $5)

You need to do this step yourself: it uses your Google sign-in and a payment.

1. Go to https://chrome.google.com/webstore/devconsole and sign in with the Google account that should own the listing. A separate account for publishing is a good idea, because the account's email can be shown publicly.
2. Accept the developer agreement.
3. Pay the one-time $5 registration fee.
4. Under **Account**, fill in the publisher name and contact email, and verify the email. You can't publish until the email is verified.

## 4. Upload and fill in the listing

1. In the dashboard, click **+ New item** and upload `dist/typeferry-1.0.0.zip`.
2. **Store listing** tab: paste the description, then choose the category and language from `store/LISTING.md`. Upload the store icon, the 3 screenshots, and the small promo tile. The marquee tile is optional. The name and summary come from the manifest.
3. **Privacy** tab: paste the single-purpose description and the four permission justifications from `store/LISTING.md`. Answer **No** to remote code. Tick no data categories, tick the three certifications, and enter your privacy policy URL.
4. **Distribution** tab: Free, Public, all regions.
5. Click **Submit for review**. Leave "publish automatically after review" on if you want it live as soon as it's approved.

Reviews usually take from a few hours to a few days. This build asks for no host permissions and runs no remote code, which tends to keep reviews short.

## Updating later

1. Bump `version` in `extension/manifest.json` (for example `1.0.1`).
2. Run `npm test`, then `npm run package`.
3. In the dashboard, open the item, go to **Package → Upload new package**, then **Submit for review**.

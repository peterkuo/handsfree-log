# HandsfreeLog

**Live app:** <https://peterkuo.github.io/handsfree-log/> · **Directory:** <https://peterkuo.github.io/webApps/>

A 100% local, zero-upload overhead capture camera for counting cash, flipping receipts, stamping paperwork, or logging warehouse handovers when both hands are busy. Mount your phone above the desk, press **Start Hands-Free**, and let the browser automatically detect when your hand enters, waits **0.4 s** after it leaves, checks **Laplacian sharpness** to reject blurry frames, plays rising blind audio cues, and numbers every shot.

When finished, export a timestamped **Contact Sheet PNG** or a lossless **ZIP archive** containing original JPEGs, the contact sheet, and a UTF-8 BOM `manifest.csv`.

> Status: **`v001 · Beta`** — core workflow, interactive Demo Desk, contact-sheet & ZIP exports, and offline single-file build are ready. Full 18-language app strings and multi-device real-hardware polish will expand in later releases.

## Interactive Demo Mode (no camera required)

HandsfreeLog opens directly onto an interactive **Demo Desk** (Cash Samples, Receipts, Parcels) so desktop browsers without a webcam can test the exact same pixel-difference motion energy and Laplacian sharpness state machine. Tap **Simulate Next Item** (or press `Space`), drag a virtual hand across the canvas, or tap **Test Blur Skip** to see automatic blur rejection. Switch to **Camera** on HTTPS (or `localhost`) to use your rear camera.

## Privacy & zero uploads

- Captured frames stay strictly in browser memory during the session — nothing is uploaded and nothing is written to your system photo album.
- Only small detection preferences and language choice are saved in `localStorage`.
- On the official site (`https://peterkuo.github.io/handsfree-log/`), [GoatCounter](https://www.goatcounter.com/help/privacy) counts online page visits under the fixed path `/handsfree-log/` with a random cache buster. URL parameters, fragments, images, notes, local previews, offline launches, and downloaded HTML files are never counted.
- Screen Wake Lock runs only while monitoring and never uses silent audio keep-alive loops.

## Updates and offline use

- **Browser tabs** (and launches from the public directory) check for a new release when opened or reloaded.
- **Installed Home Screen apps** keep a separate copy and only update when you tap **? → Check for updates and install**. Your active session is never force-reloaded.
- **Offline single-file HTML** (`Ctrl+S`, `⌘S`, or **? → Download offline HTML**) works directly from `file://` with zero network dependencies and stays fixed on that version until you download a newer copy.

## Add to Home Screen

- **iPhone / iPad (Safari):** Tap **Share** → **Add to Home Screen** → **Add**.
- **Android (Chrome):** Open the **⋮** menu → **Install** or **Add to Home screen** and follow the prompts.

## Languages

Follows the browser's primary language (`?lang=` → manual choice → primary browser tag → English). All 18 directory names and core shell/update strings are included; `en`, `zh-TW`, and `zh-CN` carry full tool translations during Beta with clean English fallback for the remaining locales.

## Version history

Open **?** and expand **Version history** while online to open or download older published builds. Each archived file is isolated and never replaces your active session or installed app.

## Development

Requires Node.js 22.15+ or 24+ and Git. Run from the project root:

```sh
node tools/icons.mjs
node tools/prepare-preview.mjs
node --test tools/verify.mjs
node tools/preview.mjs
```

Preview opens at `http://127.0.0.1:4173/`. After authorization, publish on clean `main` with `node tools/publish.mjs` (verifies `origin/main`, all 18 names in `tools/directory-names.json`, archives the prior release, pushes, and syncs the public directory).

## Author and license

I write under the pen name TaiOne, which sounds like Taiwan. If these little tools make your day a bit easier, I hope they’ll bring Taiwan a little closer to your heart.

[MIT License](LICENSE) · [Handoff](docs/HANDOFF.md)

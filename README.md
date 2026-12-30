# Craft office apps in the browser

Documents, spreadsheets, presentations and PDFs in the browser: installable, usable offline, and without an account. Your files stay on your device.

| | App | For | Opens from your file manager |
|---|---|---|---|
| <img src="public/icons/wordcraft/192.png" width="40" alt=""> | **[doc.jonas-strassel.de](https://doc.jonas-strassel.de)**<br>[WordCraft](https://github.com/storytold/wordcraft) | Documents | `.docx` `.doc` `.odt` `.rtf` `.md` and templates |
| <img src="public/icons/gridcraft/192.png" width="40" alt=""> | **[xls.jonas-strassel.de](https://xls.jonas-strassel.de)**<br>[GridCraft](https://github.com/storytold/gridcraft) | Spreadsheets | `.xlsx` `.xls` `.xlsb` `.ods` `.csv` `.tsv` and templates |
| <img src="public/icons/deckcraft/192.png" width="40" alt=""> | **[ppt.jonas-strassel.de](https://ppt.jonas-strassel.de)**<br>[DeckCraft](https://github.com/storytold/deckcraft) | Presentations | `.pptx` `.ppt` `.ppsx` and templates |
| <img src="public/icons/pdfcraft/192.png" width="40" alt=""> | **[pdf.jonas-strassel.de](https://pdf.jonas-strassel.de)**<br>[PdfCraft](https://github.com/storytold/pdfcraft) | PDFs | `.pdf` |

![The four apps, each with a file open](docs/screenshots.png)

The apps are made by the [Craft projects](https://github.com/storytold). This repository is an unofficial wrapper that turns their web releases into installable apps, and contains none of their code.

## Using it

1. Open one of the addresses above. The first start downloads the app, between about 15 and 50 MB.
2. To install it, use your browser's *Install app* or *Add to Home Screen*.
3. In Chrome and Edge on a computer, the installed app also shows up under *Open with* in your file manager.

**Updates come by themselves.** A new release downloads in the background and is used the next time you open the app, never in the middle of your work. If it doesn't start, the previous version comes back.

**Good to know**

- Old `.doc`, `.xls` and `.ppt` files open, but are saved as `.docx`, `.xlsx` and `.pptx`.
- Private windows often can't store the app, so it won't start there.
- Safari may clear the data of sites that you haven't used for a while and that aren't on your Home Screen. That includes the app's settings.
- Your files aren't uploaded. The page does ask GitHub for the latest version, so GitHub sees your IP address.

## How it works

There is no build step, and no copy of the apps here. The browser installs the official release itself:

```mermaid
sequenceDiagram
    participant B as Browser
    participant W as Worker
    participant G as GitHub
    B->>W: first visit
    W-->>B: small loader page
    B->>G: latest release?
    G-->>B: version and SHA-256
    B->>W: release zip
    W->>G: release zip
    G-->>B: passed through unchanged
    Note over B: check, unpack, add manifest,<br/>store on the device
    Note over B: from now on it starts<br/>from the device, also offline
```

- **The Worker** (`src/`) picks the app by the first part of the hostname. It passes the zip through because GitHub's downloads don't allow requests from other sites, and it does so only for these apps' web releases.
- **The installer** (`public/_pwa/core.js`) checks the zip against GitHub's SHA-256, unpacks it into Cache Storage and adds a few tags to the app's `index.html`. The new version counts only once everything is stored, so an interrupted update changes nothing.
- **The service worker** (`public/_pwa/sw.js`) serves the installed version.
- **The companion script** (`public/_pwa/app.js`) runs beside the app. It hands over files opened from the file manager, looks for updates at most every six hours, and goes back to the previous version if a new one fails. Updates wait while data saver is on or the browser reports a cellular connection.

## Running your own

You need a Cloudflare account with your domain on it. Set your `account_id` and hostnames in `wrangler.jsonc`. The first part of each hostname must match a key in `src/apps.js`.

```sh
npm install
npm run dev        # http://doc.localhost:8947, http://xls.localhost:8947, ...
npm run deploy
```

**Hold a version.** Set `pin: "0.22.0"` for an app in `src/apps.js` and deploy. Everybody moves to that version, also from a newer one.

**Add an app.** Any Craft app whose release has an `<app>-web-<version>.zip` should fit:

1. add an entry to `src/apps.js`,
2. add its hostname to `wrangler.jsonc`,
3. make its icons with `npm run icons -- <app> <icon-1024.png>`.

## Tests

```sh
npm test           # unit tests
npm run test:e2e   # the real releases in Chromium: install, offline, update, rollback, opening files
```

`SITE='https://{app}.jonas-strassel.de' npm run test:e2e` tests the live sites. GitHub Actions does that every day, because new upstream releases go live without a deploy here.

## Credits and licence

The apps and their icons belong to the Craft projects and their contributors (MIT OR Apache-2.0). The idea of a thin layer over the upstream web build comes from [sloth-os/wordcraft](https://github.com/sloth-os/wordcraft). This wrapper is [MIT](LICENSE) licensed.

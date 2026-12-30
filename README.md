# wordcraft-pwa

Installable, offline versions of the [Craft office apps](https://github.com/storytold), built from their official releases in the browser.

| App | Address |
|---|---|
| [WordCraft](https://github.com/storytold/wordcraft) (documents) | <https://word.jonas-strassel.de> |
| [GridCraft](https://github.com/storytold/gridcraft) (spreadsheets) | <https://excel.jonas-strassel.de> |
| [DeckCraft](https://github.com/storytold/deckcraft) (presentations) | <https://powerpoint.jonas-strassel.de> |
| [PdfCraft](https://github.com/storytold/pdfcraft) (PDF) | <https://pdf.jonas-strassel.de> |

This is an unofficial packaging. The apps are made by their upstream projects, and this repository contains none of their code.

## How it works

There is no build step. On the first visit the page

1. asks GitHub's API for the latest stable release and its SHA-256,
2. downloads the release's web zip, checks it and unpacks it into the browser's Cache Storage,
3. adds a manifest and a small script to the app's `index.html`.

From then on a service worker serves the app from the device, online or offline. Documents never leave the browser. GitHub sees the visitor's address when the page asks for the latest version.

One Cloudflare Worker (`src/index.js`) serves all apps and picks one by the first part of the hostname. Its only other job is passing the release zip through, because GitHub's downloads don't allow requests from other sites.

## Updates

- The app looks for a new release when it starts and every hour while it is open, at most once in six hours.
- A new release is installed in the background and used at the next launch. It never replaces a running app.
- If the new version doesn't start, the previous one comes back and that release is skipped on this device.
- With data saver on, or on a connection the browser reports as cellular, updates wait.

To hold everybody on one version, set `pin` for the app in `src/apps.js` and deploy.

## Adding an app

Any Craft app whose release has an `<app>-web-<version>.zip` fits:

1. add an entry to `src/apps.js`,
2. add its hostname to `routes` in `wrangler.jsonc`,
3. make its icons: `npm run icons -- <app> <1024px icon.png>`.

## Development

```sh
npm install
npm run dev          # http://word.localhost:8947, http://excel.localhost:8947, ...
npm test             # unit tests
npm run test:e2e     # the real releases in Chromium
npm run deploy
```

`SITE='https://{app}.jonas-strassel.de' npm run test:e2e` runs the browser tests against the live sites. GitHub Actions does that every day, because a new upstream release goes live without a deploy here.

## Limits

- The old binary formats (`.doc`, `.xls`, `.ppt`) open, but the apps save them in the current formats (`.docx`, `.xlsx`, `.pptx`).
- Opening files from the system's file manager needs an installed app in a Chromium browser.
- Private windows without service workers can't run the apps.
- Safari may delete the data of sites that aren't on the Home Screen after some time without a visit. That includes the app's settings.

## Licence

MIT. The app icons in `public/icons/` are made from the icons of the upstream projects (MIT OR Apache-2.0, © their contributors). The overlay idea comes from [sloth-os/wordcraft](https://github.com/sloth-os/wordcraft).

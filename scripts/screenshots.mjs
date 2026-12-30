// docs/screenshots.png: the live apps, each with a small sample open. node scripts/screenshots.mjs
import { chromium } from "@playwright/test";
import sharp from "sharp";

const SITE = process.env.SITE || "https://{app}.jonas-strassel.de";
const browser = await chromium.launch({ channel: "chromium", args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader", ...(process.env.CHROMIUM_ARGS?.split("|") ?? [])] });

const paper = await browser.newPage();
await paper.setContent(`<body style="font:15px/1.6 sans-serif;margin:3em"><h1 style="color:#b70228">Trail map: the ridge walk</h1>
<p>14 km, 620 m of climbing, about five hours. Start early: the last bus back leaves at 18:40.</p>
<h2>On the way</h2><ol><li>Spring at the old mill<li>Hut with a view, open from May to October<li>Summit cross, 1,482 m</ol></body>`);
const pdf = await paper.pdf({ format: "A4", printBackground: true });
const text = String.raw`{\rtf1\ansi{\fonttbl{\f0 Inter;}}{\colortbl;\red59\green91\blue219;}\f0\fs44\b\cf1 Weekend in the mountains\b0\cf0\fs24\par\par
Three days, two huts and one very long ridge. This is the plan, and what everyone brings.\par\par\fs30\b What to pack\b0\fs24\par
Rain jacket, head torch, a warm layer and more snacks than seem reasonable.\par\par\fs30\b Getting there\b0\fs24\par
The train leaves at 7:12 on Friday. We meet on the platform at seven, \i with\i0  coffee.\par}`;
const table = "Trip,Planned,Spent\nTrain,180,172\nHuts,240,240\nFood,150,163\nMaps,25,19\nTotal,595,594\n";

const shots = await Promise.all([
	["doc", "Weekend.rtf", Buffer.from(text)],
	["xls", "Budget.csv", Buffer.from(table)],
	["ppt"], // starts with a sample presentation
	["pdf", "Ridge walk.pdf", pdf],
].map(async ([app, name, content]) => {
	const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
	await page.addInitScript(() => Object.defineProperty(self, "launchQueue", { value: { setConsumer: (consumer) => { self.launchWith = consumer; } } }));
	await page.goto(SITE.replace("{app}", app));
	await page.waitForFunction(() => self.launchWith, null, { timeout: 60_000 });
	if (name) await page.evaluate(({ name, base64 }) => self.launchWith({
		files: [{ name, getFile: async () => new File([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], name) }],
	}), { name, base64: Buffer.from(content).toString("base64") });
	await page.waitForTimeout(6000);
	return sharp(await page.screenshot()).resize(960, 540).toBuffer();
}));
await browser.close();
await sharp({ create: { width: 1944, height: 1104, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
	.composite(shots.map((input, i) => ({ input, left: (i % 2) * 984, top: (i >> 1) * 564 })))
	.png({ palette: true }).toFile(new URL("../docs/screenshots.png", import.meta.url).pathname);

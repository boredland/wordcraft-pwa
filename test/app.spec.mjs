// The real upstream releases in a real browser.
import { expect, test } from "@playwright/test";
import { APPS } from "../src/apps.js";
import { wordDoc } from "./doc.mjs";

const SITE = process.env.SITE || "http://{app}.localhost:8947";

const state = (page) => page.evaluate(() => CraftPwa.readState());

// ?control turns on PdfCraft's page API; the others always have theirs.
async function open(page, key) {
	await page.goto(`${SITE.replace("{app}", key)}/?control`);
	await running(page);
}

async function running(page) {
	await expect(page.locator("canvas")).toBeVisible();
	await expect.poll(async () => (await state(page).catch(() => null))?.confirmed).toBe(true);
}

for (const key of Object.keys(APPS)) {
	test(`${key}: installs, starts, and starts again offline`, async ({ page, context }, info) => {
		await open(page, key);
		const manifest = await page.evaluate(async () => (await fetch(document.querySelector('link[rel="manifest"]').href)).json());
		expect(manifest.name).toBe(APPS[key].name);
		await info.attach("running", { body: await page.screenshot({ path: `test-results/${key}.png` }), contentType: "image/png" });

		await context.setOffline(true);
		await page.reload();
		await running(page);
	});
}

test("an update installs in the background and opens at the next launch", async ({ page }) => {
	await open(page, "xls");
	const { current } = await state(page);
	// Pretend that the installed version is an older one.
	await page.evaluate(async (version) => {
		const old = await caches.open("app-0.0.1");
		const now = await caches.open(`app-${version}`);
		for (const request of await now.keys()) {
			let response = await now.match(request);
			if (new URL(request.url).pathname === "/") {
				response = new Response((await response.text()).replace(`data-version="${version}"`, 'data-version="0.0.1"'), { headers: response.headers });
			}
			await old.put(request, response);
		}
		await CraftPwa.updateState((s) => ({ ...s, current: "0.0.1" }));
		localStorage.removeItem("craft-pwa-checked");
	}, current);
	await page.reload();
	await expect(page.locator("#craft-pwa-note")).toContainText(`${current} is ready`);
	expect(await state(page)).toMatchObject({ current, previous: "0.0.1", confirmed: false });
	await page.reload();
	await running(page);
	expect(await page.evaluate(() => caches.keys())).not.toContain("app-0.0.1");
});

test("an update that can't start gives way to the version before", async ({ page }) => {
	await open(page, "xls");
	const { current } = await state(page);
	await page.evaluate(async () => {
		const broken = await caches.open("app-99.0.0");
		const html = '<head></head><div id="gridcraft_loading"></div><script type="module">throw new Error("broken")</script>';
		await broken.put("/", new Response(CraftPwa.patchIndex(html, "99.0.0"), { headers: { "content-type": "text/html" } }));
		await CraftPwa.updateState((s) => CraftPwa.activated(s, "99.0.0"));
	}).catch(() => {});
	await page.reload();
	await expect.poll(() => state(page).catch(() => null)).toMatchObject({ current, skip: "99.0.0" });
	await running(page);
});

test("a damaged download is refused", async ({ page, context }) => {
	test.skip(!!process.env.SITE, "needs only one place to run");
	await context.route("**/upstream/*.zip", (route) => route.fulfill({ body: "not the release" }));
	await page.goto(SITE.replace("{app}", "xls"));
	await expect(page.getByRole("status")).toContainText("checksum");
	await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
	expect((await state(page)).current).toBeNull();
});

test("a service worker that doesn't start is retried, then explained", async ({ page }) => {
	await page.addInitScript(() => {
		self.tries = 0;
		ServiceWorkerContainer.prototype.register = async () => { self.tries++; throw new Error("Timed out"); };
	});
	await page.goto(SITE.replace("{app}", "xls"));
	await expect(page.getByRole("status")).toContainText("couldn't start");
	await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
	expect(await page.evaluate(() => self.tries)).toBe(2);
});

test("a broken service worker is removed, and settings survive", async ({ page }) => {
	await page.addInitScript(() => {
		const { register } = ServiceWorkerContainer.prototype;
		const { unregister } = ServiceWorkerRegistration.prototype;
		ServiceWorkerContainer.prototype.register = async function (...args) {
			const registration = await register.apply(this, args);
			if (sessionStorage.getItem("removed")) return registration;
			localStorage.setItem("a-setting", "kept");
			throw new Error("Timed out");
		};
		ServiceWorkerRegistration.prototype.unregister = function () {
			sessionStorage.setItem("removed", "1");
			return unregister.call(this);
		};
	});
	await open(page, "xls");
	expect(await page.evaluate(() => [sessionStorage.getItem("removed"), localStorage.getItem("a-setting")])).toEqual(["1", "kept"]);
});

const launches = [
	["doc", "old.doc", wordDoc("Launched from an old Word file\r")],
	["xls", "launched.csv", Buffer.from("Launched,2\n3,4\n")],
	["pdf", "launched.pdf", Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n")],
];
for (const [key, name, content] of launches) {
	test(`${key}: opens ${name} from the file manager`, async ({ page }) => {
		// Headless browsers can't be launched with a file, so the launch is simulated.
		await page.addInitScript(() => {
			Object.defineProperty(self, "launchQueue", { value: { setConsumer: (consumer) => { self.launchWith = consumer; } } });
		});
		await open(page, key);
		const accept = await page.evaluate(async () => Object.values((await (await fetch("/manifest.webmanifest")).json()).file_handlers[0].accept).flat());
		expect(accept).toContain(name.slice(name.lastIndexOf(".")));
		await page.waitForFunction(() => self.launchWith);
		await page.evaluate(({ name, base64 }) => self.launchWith({
			files: [{ name, getFile: async () => new File([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], name) }],
		}), { name, base64: content.toString("base64") });
		// Until the file is open the app answers with an error.
		const inspect = () => page.evaluate(async (id) => JSON.stringify(await self[id].docInspect()), APPS[key].id).catch(() => "");
		await expect.poll(inspect).toMatch(/Launched/i);
		await page.screenshot({ path: `test-results/launched-${key}.png` });
	});
}

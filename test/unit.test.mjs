import assert from "node:assert/strict";
import { test } from "node:test";
import { crc32, deflateRawSync } from "node:zlib";
import { APPS } from "../src/apps.js";
import worker from "../src/index.js";

globalThis.self = globalThis;
await import("../public/_pwa/core.js");
const { activated, confirmed, launched, patchIndex, rolledBack, unzip } = globalThis.CraftPwa;
const fresh = { current: null, confirmed: false, attempts: 0, previous: null, skip: null };

function zip(entries) {
	const parts = [], directory = [];
	let offset = 0;
	for (const [name, content, method] of entries) {
		const data = Buffer.from(content), packed = method ? deflateRawSync(data) : data, n = Buffer.from(name);
		// The local header gets an extra field that the directory lacks, as real zip tools do.
		const local = Buffer.alloc(30), central = Buffer.alloc(46), extra = Buffer.alloc(8);
		local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(n.length, 26); local.writeUInt16LE(extra.length, 28);
		central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(method, 10); central.writeUInt32LE(crc32(data), 16);
		central.writeUInt32LE(packed.length, 20); central.writeUInt32LE(data.length, 24);
		central.writeUInt16LE(n.length, 28); central.writeUInt32LE(offset, 42);
		parts.push(local, n, extra, packed); directory.push(central, n);
		offset += 38 + n.length + packed.length;
	}
	const central = Buffer.concat(directory), end = Buffer.alloc(22);
	end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 10);
	end.writeUInt32LE(central.length, 12); end.writeUInt32LE(offset, 16);
	return new Blob([...parts, central, end]);
}

test("unzip reads stored and deflated files and drops the top folder", async () => {
	const files = await unzip(zip([["app/", "", 0], ["app/index.html", "<p>".repeat(500), 8], ["app/a/b.js", "x", 0]]));
	assert.deepEqual([...files.keys()], ["index.html", "a/b.js"]);
	assert.equal(await new Response(files.get("index.html").stream()).text(), "<p>".repeat(500));
	assert.equal(await new Response(files.get("a/b.js").stream()).text(), "x");
});

test("unzip refuses something that isn't a zip", async () => {
	await assert.rejects(unzip(new Blob(["<html>".repeat(50)])), /Not a zip/);
});

test("an update that never starts gives way to the version before, and is skipped", () => {
	let state = activated(confirmed(activated(fresh, "1.0.0"), "1.0.0"), "1.1.0");
	assert.equal(state.previous, "1.0.0");
	for (let i = 0; i < 10 && state.current === "1.1.0"; i++) state = launched(state) ?? state;
	assert.equal(state.current, "1.0.0");
	assert.equal(state.skip, "1.1.0");
	assert.equal(launched(state), null);
});

test("a version that started is kept, and a first install has nothing to go back to", () => {
	const good = confirmed(activated(fresh, "1.0.0"), "1.0.0");
	assert.equal(rolledBack(good, "1.0.0"), null);
	assert.equal(rolledBack(activated(fresh, "1.0.0"), "1.0.0"), null);
	// A window still running the old version doesn't confirm the new one.
	assert.equal(confirmed(activated(good, "1.1.0"), "1.0.0"), null);
});

test("two updates without a launch between them still go back to the one that worked", () => {
	const good = confirmed(activated(fresh, "1.0.0"), "1.0.0");
	assert.equal(activated(activated(good, "1.1.0"), "1.2.0").previous, "1.0.0");
});

test("our manifest link comes before any upstream one", () => {
	const html = patchIndex('<html><head><link rel="manifest" href="theirs"></head></html>', "1.0.0");
	assert.ok(html.indexOf("/manifest.webmanifest") < html.indexOf("theirs"));
	assert.throws(() => patchIndex("<p>nothing</p>", "1.0.0"));
});

test("the current release comes from the release pages, or from the pin", async (t) => {
	const sum = "a".repeat(64);
	let sums = `${"b".repeat(64)}  gridcraft-web-1.2.3.zip.asc\n${sum}  gridcraft-web-1.2.3.zip\n`;
	t.mock.method(globalThis, "fetch", async (url) => url.endsWith("/latest")
		? new Response(null, { status: 302, headers: { location: "https://github.com/storytold/gridcraft/releases/tag/v1.2.3" } })
		: new Response(sums));
	const get = () => worker.fetch(new Request("https://xls.example.org/upstream/release.json"), {});
	assert.deepEqual(await (await get()).json(), { version: "1.2.3", sha256: sum });
	sums = "";
	assert.equal((await get()).status, 502);
	t.after(() => { APPS.xls.pin = null; });
	APPS.xls.pin = "1.0.0";
	sums = `${sum}  gridcraft-web-1.0.0.zip\n`;
	assert.equal((await (await get()).json()).version, "1.0.0");
});

test("the proxy only fetches this app's release zip", async (t) => {
	const asked = [];
	t.mock.method(globalThis, "fetch", async (url) => { asked.push(url); return new Response("zip"); });
	const env = { ASSETS: { fetch: async () => new Response("asset", { status: 404 }) } };
	const get = (url) => worker.fetch(new Request(url), env);
	assert.equal((await get("https://xls.example.org/upstream/1.2.3.zip")).status, 200);
	for (const path of ["1.2.3-nightly.zip", "..%2f1.2.3.zip", "1.2.3.zip/x", "https://example.org/1.2.3.zip"]) {
		assert.equal((await get(`https://xls.example.org/upstream/${path}`)).status, 404);
	}
	assert.equal((await get("https://constructor.example.org/")).status, 404);
	assert.deepEqual(asked, ["https://github.com/storytold/gridcraft/releases/download/v1.2.3/gridcraft-web-1.2.3.zip"]);
});

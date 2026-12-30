// Shared by the loader, the running app's page and the service worker (importScripts), hence a
// classic script. Installs upstream releases into Cache Storage and tracks which one is in use.
"use strict";

(() => {
	const STATE_CACHE = "state";
	const STATE_URL = "/_pwa/state.json";
	const MAX_ATTEMPTS = 3;
	const cacheName = (version) => `app-${version}`;

	// --- State --------------------------------------------------------------------------------
	// current   the version the next launch opens
	// confirmed whether current has started successfully at least once
	// attempts  launches of an unconfirmed current
	// previous  the version to go back to while current is unconfirmed
	// skip      a version that failed to start here and isn't installed again

	const EMPTY = { current: null, confirmed: false, attempts: 0, previous: null, skip: null };

	async function readState() {
		const cache = await caches.open(STATE_CACHE);
		const stored = await cache.match(STATE_URL);
		return { ...EMPTY, ...(stored ? await stored.json() : {}) };
	}

	/// Change the state under a lock: windows and the service worker all write it.
	function updateState(change) {
		return navigator.locks.request("craft-state", async () => {
			const state = await readState();
			const next = change(state);
			if (!next) return state;
			const cache = await caches.open(STATE_CACHE);
			await cache.put(STATE_URL, new Response(JSON.stringify(next)));
			await dropUnused(next);
			return next;
		});
	}

	async function dropUnused(state) {
		const keep = [state.current, state.previous].filter(Boolean).map(cacheName);
		for (const name of await caches.keys()) {
			if (name.startsWith("app-") && !keep.includes(name)) await caches.delete(name);
		}
	}

	const activated = (state, version) => ({
		...state,
		previous: state.confirmed ? state.current : state.previous,
		current: version,
		confirmed: false,
		attempts: 0,
	});

	const confirmed = (state, version) =>
		state.current === version && !state.confirmed ? { ...state, confirmed: true, attempts: 0, previous: null } : null;

	const rolledBack = (state, version) =>
		state.current === version && !state.confirmed && state.previous
			? { ...EMPTY, current: state.previous, confirmed: true, skip: version }
			: null;

	/// Count a launch. A version that never came up in MAX_ATTEMPTS launches is given up.
	const launched = (state) => {
		if (!state.current || state.confirmed) return null;
		if (state.attempts >= MAX_ATTEMPTS && state.previous) return rolledBack(state, state.current);
		return { ...state, attempts: state.attempts + 1 };
	};

	// --- Releases -----------------------------------------------------------------------------

	/// The release to run: the pinned one, or the latest stable one.
	async function findRelease(app) {
		const which = app.pin ? `tags/v${app.pin}` : "latest";
		const response = await fetch(`https://api.github.com/repos/storytold/${app.id}/releases/${which}`, {
			headers: { accept: "application/vnd.github+json" },
			cache: "no-cache",
		});
		if (!response.ok) throw new Error(`GitHub answered ${response.status} when asked for the latest version`);
		return parseRelease(app, await response.json());
	}

	function parseRelease(app, release) {
		const version = /^v(\d+\.\d+\.\d+)$/.exec(release.tag_name)?.[1];
		const asset = version && release.assets.find((a) => a.name === `${app.id}-web-${version}.zip`);
		const sha256 = /^sha256:([0-9a-f]{64})$/.exec(asset?.digest ?? "")?.[1];
		if (!sha256) throw new Error(`Release ${release.tag_name} has no web version`);
		return { version, sha256, size: asset.size };
	}

	/// Download, check and unpack a release, then make it the one the next launch opens. The state
	/// changes last, so an interrupted install leaves the version in use alone.
	function install(app, release, onProgress = () => {}) {
		return navigator.locks.request("craft-install", async () => {
			const before = await readState();
			if (before.current === release.version) return;
			const zip = await download(release, onProgress);
			onProgress({ phase: "unpack" });
			const name = cacheName(release.version);
			await caches.delete(name);
			try {
				const cache = await caches.open(name);
				const files = await unzip(zip);
				if (!files.has("index.html")) throw new Error("The release has no index.html");
				for (const [path, file] of files) {
					const type = contentType(path);
					const content = path === "index.html" ? patchIndex(await new Response(file.stream()).text(), release.version) : file.stream();
					const headers = { "content-type": type, "cross-origin-opener-policy": "same-origin", "x-content-type-options": "nosniff" };
					await cache.put(path === "index.html" ? "/" : `/${path}`, new Response(content, { headers }));
				}
			} catch (error) {
				await caches.delete(name);
				throw error;
			}
			await updateState((state) => activated(state, release.version));
		});
	}

	async function download(release, onProgress) {
		const response = await fetch(`/upstream/${release.version}.zip`);
		if (!response.ok) throw new Error(`The download failed (${response.status})`);
		const chunks = [];
		let loaded = 0;
		const reader = response.body.getReader();
		for (;;) {
			const { done, value } = await reader.read();
			if (done) break;
			chunks.push(value);
			loaded += value.length;
			onProgress({ phase: "download", loaded, total: release.size });
		}
		const zip = new Blob(chunks);
		const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", await zip.arrayBuffer()));
		const hex = Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("");
		if (hex !== release.sha256) throw new Error("The download is damaged (its checksum doesn't match)");
		return zip;
	}

	const TYPES = {
		html: "text/html; charset=utf-8",
		js: "text/javascript; charset=utf-8",
		wasm: "application/wasm",
		txt: "text/plain; charset=utf-8",
		css: "text/css; charset=utf-8",
		json: "application/json",
		ico: "image/x-icon",
		png: "image/png",
		svg: "image/svg+xml",
		woff2: "font/woff2",
	};
	const contentType = (path) => TYPES[path.split(".").pop().toLowerCase()] ?? "application/octet-stream";

	/// Upstream's page with our manifest and script. Ours comes first in <head>, because browsers
	/// use the first manifest link and upstream may add its own some day.
	function patchIndex(html, version) {
		const head = /<head[^>]*>/i.exec(html);
		if (!head) throw new Error("The release's page has a layout this installer doesn't know");
		const at = head.index + head[0].length;
		const added = [
			'<meta charset="utf-8">',
			'<link rel="manifest" href="/manifest.webmanifest">',
			'<link rel="apple-touch-icon" href="/icons/192.png">',
			'<script src="/_pwa/config.js" defer></script>',
			'<script src="/_pwa/core.js" defer></script>',
			`<script src="/_pwa/app.js" data-version="${version}" defer></script>`,
		];
		return `${html.slice(0, at)}\n  ${added.join("\n  ")}${html.slice(at)}`;
	}

	// --- Zip ----------------------------------------------------------------------------------

	/// The files of a zip without its top folder: path -> { stream() }. Reads what release zips
	/// use (stored and deflated entries); zip64 and encryption are refused.
	async function unzip(blob) {
		const tail = new DataView(await blob.slice(Math.max(0, blob.size - 65557)).arrayBuffer());
		let end = tail.byteLength - 22;
		while (end >= 0 && tail.getUint32(end, true) !== 0x06054b50) end--;
		if (end < 0) throw new Error("Not a zip file");
		const count = tail.getUint16(end + 10, true);
		const size = tail.getUint32(end + 12, true);
		const start = tail.getUint32(end + 16, true);
		if (count === 0xffff || start === 0xffffffff) throw new Error("zip64 is not supported");

		const directory = await blob.slice(start, start + size).arrayBuffer();
		const view = new DataView(directory);
		const files = new Map();
		for (let i = 0, at = 0; i < count; i++) {
			if (view.getUint32(at, true) !== 0x02014b50) throw new Error("Damaged zip directory");
			const flags = view.getUint16(at + 8, true);
			const method = view.getUint16(at + 10, true);
			const packed = view.getUint32(at + 20, true);
			const nameLength = view.getUint16(at + 28, true);
			const local = view.getUint32(at + 42, true);
			const name = new TextDecoder().decode(new Uint8Array(directory, at + 46, nameLength));
			at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);

			const path = name.split("/").slice(1).join("/");
			if (!path || path.endsWith("/")) continue;
			if (flags & 1 || (method !== 0 && method !== 8)) throw new Error(`Can't unpack ${name}`);
			// The local header repeats the name but may have another extra field.
			const header = new DataView(await blob.slice(local, local + 30).arrayBuffer());
			const data = local + 30 + header.getUint16(26, true) + header.getUint16(28, true);
			const raw = blob.slice(data, data + packed);
			files.set(path, { stream: () => (method === 0 ? raw.stream() : raw.stream().pipeThrough(new DecompressionStream("deflate-raw"))) });
		}
		return files;
	}

	self.CraftPwa = {
		cacheName, readState, updateState, activated, confirmed, rolledBack, launched,
		findRelease, parseRelease, install, patchIndex, unzip,
	};
})();

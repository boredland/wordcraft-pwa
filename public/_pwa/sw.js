// Serves the installed app from Cache Storage; without one, the loader. {{build}}
"use strict";

importScripts("/_pwa/config.js", "/_pwa/core.js");

const SHELL = "shell-{{build}}";
const SHELL_FILES = [
	"/", "/_pwa/config.js", "/_pwa/core.js", "/_pwa/app.js", "/_pwa/loader.js",
	"/manifest.webmanifest", "/icons/192.png", "/icons/512.png", "/icons/maskable-512.png",
];

self.addEventListener("install", (event) => {
	event.waitUntil((async () => {
		const cache = await caches.open(SHELL);
		await cache.addAll(SHELL_FILES.map((url) => new Request(url, { cache: "reload" })));
		await self.skipWaiting();
	})());
});

self.addEventListener("activate", (event) => {
	event.waitUntil((async () => {
		for (const name of await caches.keys()) {
			if (name.startsWith("shell-") && name !== SHELL) await caches.delete(name);
		}
		await self.clients.claim();
	})());
});

self.addEventListener("fetch", (event) => {
	const url = new URL(event.request.url);
	if (event.request.method !== "GET" || url.origin !== self.location.origin) return;
	if (url.pathname.startsWith("/upstream/")) return;
	if (event.request.mode === "navigate") {
		if (url.pathname === "/" || url.pathname === "/index.html") event.respondWith(page());
		return;
	}
	event.respondWith(file(event.request, url));
});

async function page() {
	const state = await CraftPwa.updateState(CraftPwa.launched);
	if (state.current) {
		const cached = await (await caches.open(CraftPwa.cacheName(state.current))).match("/");
		if (cached) return cached;
		// The browser dropped the files but not the state: install again.
		await CraftPwa.updateState(() => ({ current: null }));
	}
	return (await (await caches.open(SHELL)).match("/")) ?? fetch("/");
}

async function file(request, url) {
	const shell = await (await caches.open(SHELL)).match(url.pathname);
	if (shell) return shell;
	const { current } = await CraftPwa.readState();
	if (current) {
		const cached = await (await caches.open(CraftPwa.cacheName(current))).match(url.pathname);
		if (cached) return cached;
	}
	// A window still open on the version before.
	return (await caches.match(url.pathname)) ?? fetch(request);
}

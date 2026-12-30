import { APPS, manifest } from "./apps.js";

const VERSION = /^\/upstream\/(\d{1,5}\.\d{1,5}\.\d{1,5})\.zip$/;
const MONTH = 30 * 24 * 3600;

const CSP = [
	"default-src 'self'",
	"connect-src 'self' https://api.github.com",
	"style-src 'self' 'unsafe-inline'",
	"frame-ancestors 'none'",
	"base-uri 'none'",
].join("; ");

export default {
	async fetch(request, env) {
		const url = new URL(request.url);
		const key = url.hostname.split(".")[0];
		const app = Object.hasOwn(APPS, key) ? APPS[key] : null;
		if (!app) return text("Unknown app", 404);
		if (request.method !== "GET" && request.method !== "HEAD") return text("Method not allowed", 405);

		const release = VERSION.exec(url.pathname);
		if (release) return upstream(app, release[1], request.method);

		switch (url.pathname) {
			case "/":
			case "/index.html":
				return template(env, url, "/_pwa/loader.html", app, "text/html", { "content-security-policy": CSP });
			case "/sw.js":
				return template(env, url, "/_pwa/sw.js", app, "text/javascript");
			case "/_pwa/config.js": {
				const { id, name, pin } = app;
				return body(`self.CRAFT_APP = ${JSON.stringify({ id, name, pin })};\n`, "text/javascript");
			}
			case "/manifest.webmanifest":
				return body(JSON.stringify(manifest(app)), "application/manifest+json");
		}
		if (url.pathname.startsWith("/icons/")) url.pathname = `/icons/${app.id}/${url.pathname.slice("/icons/".length)}`;
		return env.ASSETS.fetch(new Request(url, request));
	},
};

/// The release zip as GitHub serves it. Browsers can't fetch it themselves because GitHub sends no
/// CORS header. Only this app's web zip can be asked for, so this is no open proxy.
async function upstream(app, version, method) {
	const file = `${app.id}-web-${version}.zip`;
	const response = await fetch(`https://github.com/storytold/${app.id}/releases/download/v${version}/${file}`, {
		method,
		headers: { "user-agent": "craft-pwa" },
		cf: { cacheEverything: true, cacheTtlByStatus: { "200-299": MONTH, "300-599": 0 } },
	});
	if (!response.ok) {
		await response.body?.cancel();
		return text("Release not available", response.status === 404 ? 404 : 502);
	}
	const headers = new Headers({
		"content-type": "application/zip",
		// The browser keeps the unpacked files, so its HTTP cache need not hold the zip too.
		"cache-control": "no-store",
		"x-content-type-options": "nosniff",
	});
	const length = response.headers.get("content-length");
	if (length) headers.set("content-length", length);
	return new Response(response.body, { headers });
}

async function template(env, url, path, app, type, headers) {
	const asset = await env.ASSETS.fetch(new URL(path, url));
	const values = { name: app.name, color: app.color, build: env.VERSION?.id || "dev" };
	const filled = (await asset.text()).replace(/\{\{(\w+)\}\}/g, (all, name) => values[name] ?? all);
	return body(filled, type, headers);
}

function body(content, type, headers) {
	return new Response(content, {
		headers: { "content-type": `${type}; charset=utf-8`, "cache-control": "no-cache", "x-content-type-options": "nosniff", ...headers },
	});
}

function text(message, status) {
	return new Response(message, { status, headers: { "content-type": "text/plain; charset=utf-8" } });
}

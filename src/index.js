import { APPS, manifest } from "./apps.js";

const VERSION = /^\/upstream\/(\d{1,5}\.\d{1,5}\.\d{1,5})\.zip$/;
const MONTH = 30 * 24 * 3600;
const MINUTES = 10 * 60;

const CSP = [
	"default-src 'self'",
	"connect-src 'self'",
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
			case "/upstream/release.json":
				return currentRelease(app);
			case "/":
			case "/index.html":
				return template(env, url, ["/_pwa/loader.html"], app, "text/html", { "content-security-policy": CSP });
			case "/sw.js":
				// One file: a worker that has to load more scripts while it starts can time out.
				return template(env, url, ["/_pwa/core.js", "/_pwa/sw.js"], app, "text/javascript");
			case "/_pwa/config.js": {
				const { id, name } = app;
				return body(`self.CRAFT_APP = ${JSON.stringify({ id, name })};\n`, "text/javascript");
			}
			case "/manifest.webmanifest":
				return body(JSON.stringify(manifest(app)), "application/manifest+json");
		}
		if (url.pathname.startsWith("/icons/")) url.pathname = `/icons/${app.id}/${url.pathname.slice("/icons/".length)}`;
		return env.ASSETS.fetch(new Request(url, request));
	},
};

/// The version to run (the pinned one, or the latest stable one) and its zip's checksum. Read from
/// the release pages, because GitHub's API only answers 60 anonymous requests an hour.
async function currentRelease(app) {
	const releases = `https://github.com/storytold/${app.id}/releases`;
	let version = app.pin;
	if (!version) {
		const latest = await fetch(`${releases}/latest`, {
			redirect: "manual",
			headers: { "user-agent": "craft-pwa" },
			cf: { cacheEverything: true, cacheTtlByStatus: { "300-399": MINUTES, "200-299": 0, "400-599": 0 } },
		});
		await latest.body?.cancel();
		version = /\/tag\/v(\d+\.\d+\.\d+)$/.exec(latest.headers.get("location") ?? "")?.[1];
	}
	if (!version) return text("Can't tell the latest version", 502);
	const sums = await fetch(`${releases}/download/v${version}/SHA256SUMS.txt`, {
		headers: { "user-agent": "craft-pwa" },
		cf: { cacheEverything: true, cacheTtlByStatus: { "200-299": MINUTES, "300-599": 0 } },
	});
	const file = `${app.id}-web-${version}.zip`;
	const line = sums.ok ? (await sums.text()).split(/\r?\n/).find((l) => l.split(/\s+\*?/)[1] === file) : null;
	const sha256 = /^[0-9a-f]{64}\b/.exec(line ?? "")?.[0];
	if (!sha256) return text(`Release ${version} has no web version`, 502);
	return body(JSON.stringify({ version, sha256 }), "application/json");
}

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

async function template(env, url, paths, app, type, headers) {
	const files = await Promise.all(paths.map(async (path) => (await env.ASSETS.fetch(new URL(path, url))).text()));
	const values = { name: app.name, color: app.color, build: env.VERSION?.id || "dev" };
	const filled = files.join("\n").replace(/\{\{(\w+)\}\}/g, (all, name) => values[name] ?? all);
	return body(filled, type, headers);
}

function body(content, type, headers) {
	return new Response(content, {
		headers: { "content-type": `${type}; charset=utf-8`, "cache-control": "no-cache, no-transform", "x-content-type-options": "nosniff", ...headers },
	});
}

function text(message, status) {
	return new Response(message, { status, headers: { "content-type": "text/plain; charset=utf-8" } });
}

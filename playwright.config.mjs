import { defineConfig } from "@playwright/test";

// SITE is the address pattern: the local Worker by default, https://{app}.jonas-strassel.de live.
const live = process.env.SITE;
export default defineConfig({
	testDir: "test",
	testMatch: "*.spec.mjs",
	fullyParallel: true,
	workers: process.env.CI ? 2 : 5,
	timeout: 180_000,
	expect: { timeout: 90_000 },
	use: {
		browserName: "chromium",
		channel: "chromium",
		launchOptions: { args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader", ...(process.env.CHROMIUM_ARGS?.split("|") ?? [])] },
		screenshot: "only-on-failure",
	},
	webServer: live ? undefined : { command: "npm run dev", port: 8947, reuseExistingServer: false },
});

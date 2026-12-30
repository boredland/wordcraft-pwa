// First start: install the app, then load it through the service worker.
"use strict";

(() => {
	const status = document.getElementById("status");
	const progress = document.getElementById("progress");
	const retry = document.getElementById("retry");
	const megabytes = (bytes) => Math.round(bytes / 1e6);

	const say = (message) => {
		if (status.textContent !== message) status.textContent = message;
	};

	function show({ phase, loaded, total }) {
		if (phase === "download") {
			if (!total) return say(`Downloading: ${megabytes(loaded)} MB`);
			progress.max = total;
			progress.value = loaded;
			// In steps, so that screen readers aren't flooded.
			say(`Downloading ${megabytes(total)} MB: ${Math.floor((loaded / total) * 10) * 10}%`);
		} else {
			progress.removeAttribute("value");
			say("Unpacking…");
		}
	}

	const within = (promise, seconds) => Promise.race([
		promise,
		new Promise((_, reject) => setTimeout(() => reject(new Error(`Nothing happened for ${seconds} seconds`)), seconds * 1000)),
	]);

	/// Remove what an earlier failed start left behind. Settings, fonts and installed versions stay.
	async function cleanUp() {
		for (const registration of await navigator.serviceWorker.getRegistrations()) await registration.unregister();
		for (const name of await caches.keys()) {
			if (name.startsWith("shell-")) await caches.delete(name);
		}
	}

	/// Chrome can time out starting a worker, and then keep a broken one that never starts either.
	/// So the second attempt begins from nothing.
	async function startWorker() {
		for (let attempt = 1; ; attempt++) {
			try {
				await within(navigator.serviceWorker.register("/sw.js"), 45);
				return await within(navigator.serviceWorker.ready, 45);
			} catch (error) {
				console.error(error);
				if (attempt === 2) {
					throw new Error("The browser couldn't start the part that stores the app on this device. " +
						`Restarting the device or deleting this site's data in the browser often helps. (${error.message})`, { cause: error });
				}
				say("Still getting ready…");
				await within(cleanUp(), 10).catch((problem) => console.error(problem));
			}
		}
	}

	async function start() {
		retry.hidden = true;
		progress.hidden = false;
		progress.removeAttribute("value");
		say("Getting ready…");
		try {
			if (!navigator.serviceWorker || !self.caches || !navigator.locks) {
				throw new Error("This browser window can't store the app. Private windows often can't; try a normal one");
			}
			await startWorker();
			if (!(await CraftPwa.readState()).current) {
				await navigator.storage?.persist?.();
				await CraftPwa.install(await CraftPwa.findRelease(), show);
			}
			// Installed, yet this page came up: a forced reload goes past the service worker once.
			if (sessionStorage.getItem("craft-reloaded")) {
				sessionStorage.removeItem("craft-reloaded");
				throw new Error("The app is installed but didn't open");
			}
			sessionStorage.setItem("craft-reloaded", "1");
			location.reload();
		} catch (error) {
			console.error(error);
			progress.hidden = true;
			retry.hidden = false;
			say(navigator.onLine ? error.message.replace(/[^.)]$/, "$&.") : "You're offline. The first start needs a connection.");
		}
	}

	retry.addEventListener("click", start);
	start();
})();

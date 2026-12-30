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
			progress.max = total;
			progress.value = loaded;
			// In steps, so that screen readers aren't flooded.
			say(`Downloading ${megabytes(total)} MB: ${Math.floor((loaded / total) * 10) * 10}%`);
		} else {
			progress.removeAttribute("value");
			say("Unpacking…");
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
			await navigator.serviceWorker.register("/sw.js");
			await navigator.serviceWorker.ready;
			if (!(await CraftPwa.readState()).current) {
				await navigator.storage?.persist?.();
				await CraftPwa.install(CRAFT_APP, await CraftPwa.findRelease(CRAFT_APP), show);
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
			say(navigator.onLine ? `${error.message}.` : "You're offline. The first start needs a connection.");
		}
	}

	retry.addEventListener("click", start);
	start();
})();

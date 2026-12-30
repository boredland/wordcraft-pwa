// Runs beside the app: opens files from the system, confirms that the version starts, and installs
// new releases in the background for the next launch.
"use strict";

(() => {
	const VERSION = document.currentScript.dataset.version;
	const HOUR = 3600 * 1000;
	const CHECK_EVERY = 6 * HOUR;
	const CHECKED = "craft-pwa-checked";
	const canvas = document.querySelector("canvas");
	sessionStorage.removeItem("craft-reloaded");

	navigator.serviceWorker?.register("/sw.js").catch((error) => console.warn("craft-pwa:", error));

	started().then(async () => {
		openLaunchedFiles();
		await CraftPwa.updateState((state) => CraftPwa.confirmed(state, VERSION));
		await update();
		setInterval(update, HOUR);
	}, giveUp).catch((error) => console.warn("craft-pwa:", error));

	/// Resolves once the app runs. Its framework (eframe) then handles drags over the canvas and
	/// cancels their events, so an empty drag tells, and tells too that files can be handed over.
	function started() {
		return new Promise((resolve, reject) => {
			const drag = (type) => canvas.dispatchEvent(new DragEvent(type, { dataTransfer: new DataTransfer(), cancelable: true }));
			const timer = setInterval(() => {
				if (/failed to start/i.test(document.body.textContent)) finish(reject, new Error(document.body.textContent.trim()));
				else if (canvas && !drag("dragover")) {
					drag("dragleave");
					finish(resolve);
				}
			}, 200);
			// The module that starts the wasm failed to load or threw.
			const onError = (event) => finish(reject, event.error ?? event.reason ?? new Error(event.message));
			addEventListener("error", onError);
			addEventListener("unhandledrejection", onError);
			const finish = (settle, value) => {
				clearInterval(timer);
				removeEventListener("error", onError);
				removeEventListener("unhandledrejection", onError);
				settle(value);
			};
		});
	}

	/// Back to the version before, if this one never started here.
	async function giveUp(error) {
		console.error("craft-pwa: the app didn't start:", error);
		const state = await CraftPwa.updateState((s) => CraftPwa.rolledBack(s, VERSION));
		if (state.current && state.current !== VERSION) location.reload();
	}

	async function update() {
		try {
			const { saveData, type } = navigator.connection ?? {};
			if (!navigator.onLine || saveData || type === "cellular") return;
			if (Date.now() - Number(localStorage.getItem(CHECKED) ?? 0) < CHECK_EVERY) return;
			const release = await CraftPwa.findRelease(CRAFT_APP);
			localStorage.setItem(CHECKED, String(Date.now()));
			const { current, skip } = await CraftPwa.readState();
			if (release.version === current || release.version === skip) return;
			await CraftPwa.install(CRAFT_APP, release);
			notify(`${CRAFT_APP.name} ${release.version} is ready. It will be used the next time you open the app.`);
		} catch (error) {
			console.warn("craft-pwa: update check:", error);
		}
	}

	function notify(message) {
		const note = document.createElement("div");
		note.id = "craft-pwa-note";
		note.setAttribute("role", "status");
		note.style.cssText = "position:fixed;right:16px;bottom:40px;max-width:20rem;padding:10px 14px;border-radius:8px;" +
			"background:#222;color:#fff;font:14px/1.4 system-ui,sans-serif;box-shadow:0 2px 12px #0006;pointer-events:none;z-index:1";
		document.body.append(note);
		// A live region is read out when it changes, not when it appears.
		requestAnimationFrame(() => { note.textContent = message; });
		setTimeout(() => note.remove(), 10000);
	}

	/// Files opened with the installed app from the system's file manager. The app gets them the way
	/// it gets files dropped on its window, so they open under the same rules.
	function openLaunchedFiles() {
		self.launchQueue?.setConsumer(async ({ files }) => {
			if (!files?.length) return;
			const transfer = new DataTransfer();
			for (const handle of files) {
				try {
					transfer.items.add(await handle.getFile());
				} catch (error) {
					notify(`Couldn't read ${handle.name}.`);
					console.warn("craft-pwa:", error);
				}
			}
			if (!transfer.files.length) return;
			canvas.dispatchEvent(new DragEvent("drop", { dataTransfer: transfer, bubbles: true, cancelable: true }));
		});
	}
})();

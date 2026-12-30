// One entry per app, keyed by the first label of the hostname (word.example.org, word.localhost).
//
// `id` is the upstream name: the GitHub repo storytold/<id>, its release file
// <id>-web-<version>.zip.
// `pin` holds everybody on one version ("0.22.0"), down as well as up; null follows the latest
// stable release.
export const APPS = {
	word: {
		id: "wordcraft",
		name: "WordCraft",
		description: "Open-source word processor",
		color: "#e6e6e6",
		pin: null,
		accept: {
			"application/vnd.openxmlformats-officedocument.wordprocessingml.document": [".docx"],
			"application/vnd.ms-word.document.macroEnabled.12": [".docm"],
			"application/vnd.openxmlformats-officedocument.wordprocessingml.template": [".dotx"],
			"application/vnd.ms-word.template.macroEnabled.12": [".dotm"],
			"application/msword": [".doc", ".dot"],
			"application/vnd.oasis.opendocument.text": [".odt"],
			"application/rtf": [".rtf"],
			"text/markdown": [".md", ".markdown"],
		},
	},
	excel: {
		id: "gridcraft",
		name: "GridCraft",
		description: "Open-source spreadsheet",
		color: "#f3f3f3",
		pin: null,
		accept: {
			"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [".xlsx"],
			"application/vnd.ms-excel.sheet.macroEnabled.12": [".xlsm"],
			"application/vnd.openxmlformats-officedocument.spreadsheetml.template": [".xltx"],
			"application/vnd.ms-excel.template.macroEnabled.12": [".xltm"],
			"application/vnd.ms-excel": [".xls", ".xlt"],
			"application/vnd.ms-excel.sheet.binary.macroEnabled.12": [".xlsb"],
			"application/vnd.oasis.opendocument.spreadsheet": [".ods"],
			"text/csv": [".csv"],
			"text/tab-separated-values": [".tsv"],
		},
	},
	powerpoint: {
		id: "deckcraft",
		name: "DeckCraft",
		description: "Open-source presentations",
		color: "#262626",
		pin: null,
		accept: {
			"application/vnd.openxmlformats-officedocument.presentationml.presentation": [".pptx"],
			"application/vnd.openxmlformats-officedocument.presentationml.template": [".potx"],
			"application/vnd.openxmlformats-officedocument.presentationml.slideshow": [".ppsx"],
			"application/vnd.ms-powerpoint": [".ppt", ".pot", ".pps"],
		},
	},
	pdf: {
		id: "pdfcraft",
		name: "PdfCraft",
		description: "Open-source PDF reader and editor",
		color: "#f1f1f3",
		pin: null,
		accept: { "application/pdf": [".pdf"] },
	},
};

export function manifest(app) {
	const icon = (file, size, purpose) => ({ src: `/icons/${file}.png`, sizes: `${size}x${size}`, type: "image/png", purpose });
	return {
		id: "/",
		name: app.name,
		short_name: app.name,
		description: app.description,
		start_url: "/",
		scope: "/",
		display: "standalone",
		background_color: app.color,
		theme_color: app.color,
		icons: [icon("192", 192, "any"), icon("512", 512, "any"), icon("maskable-512", 512, "maskable")],
		launch_handler: { client_mode: "focus-existing" },
		file_handlers: [{ action: "/", accept: app.accept }],
	};
}

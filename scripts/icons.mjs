// public/icons/<id>/ from upstream's 1024 px app icon: node scripts/icons.mjs <id> <icon.png>
import { mkdir } from "node:fs/promises";
import sharp from "sharp";

const [id, source] = process.argv.slice(2);
if (!source) throw new Error("usage: node scripts/icons.mjs <id> <icon.png>");
const out = new URL(`../public/icons/${id}/`, import.meta.url).pathname;
await mkdir(out, { recursive: true });
for (const size of [192, 512]) await sharp(source).resize(size, size).png().toFile(`${out}${size}.png`);
// Maskable icons may be cut to a circle, so the picture stays inside the middle 80%, on the icon's
// own tile colour (read at the middle of its top edge).
const tile = await sharp(source).trim().png().toBuffer({ resolveWithObject: true });
const [r, g, b] = await sharp(tile.data).extract({ left: tile.info.width >> 1, top: 15, width: 1, height: 1 }).raw().toBuffer();
const inner = await sharp(tile.data).resize(440, 440, { fit: "contain", background: { r, g, b, alpha: 0 } }).png().toBuffer();
await sharp({ create: { width: 512, height: 512, channels: 4, background: { r, g, b, alpha: 1 } } }).composite([{ input: inner }]).png().toFile(`${out}maskable-512.png`);
console.log(id, r, g, b);

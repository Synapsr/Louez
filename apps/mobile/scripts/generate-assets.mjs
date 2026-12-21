#!/usr/bin/env node
/**
 * Draws the app's icons and splash images from the dashboard's mark
 * (apps/web/public/favicon.svg), the way the dashboard draws its app tile
 * (apps/web/components/dashboard/app-tile.tsx): the mark in the warm ink
 * (#100e0b) at about 72% of a white tile. The PNGs are committed; run again
 * after the mark changes.
 *
 *   pnpm assets
 */
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import sharp from "sharp";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "assets");
const INK = "#100e0b";
const LIGHT_MARK = "#f3f1ed";
const WHITE = "#ffffff";

/** The mark alone, in one colour (the favicon's dark-tab style removed). */
function markSvg(color) {
  const source = readFileSync(join(root, "../web/public/favicon.svg"), "utf8");
  return source
    .replace(/<style>[\s\S]*?<\/style>/g, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/fill="#[0-9a-fA-F]{3,8}"/g, `fill="${color}"`);
}

/** The mark rendered `size` pixels wide, transparent around it. */
function mark(color, size) {
  return sharp(Buffer.from(markSvg(color)), { density: Math.ceil((72 * size) / 154) + 1 })
    .resize(size, size, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();
}

/** A `canvas`-wide square with the mark centred at `ratio` of its side. */
async function tile({ canvas, ratio, color, background }) {
  const size = Math.round(canvas * ratio);
  const offset = Math.round((canvas - size) / 2);
  const base = sharp({
    create: {
      width: canvas,
      height: canvas,
      channels: 4,
      background: background ?? { r: 0, g: 0, b: 0, alpha: 0 },
    },
  });
  return base.composite([{ input: await mark(color, size), left: offset, top: offset }]).png();
}

async function write(name, image, { opaque = false } = {}) {
  const file = join(out, name);
  const pipeline = opaque ? image.flatten({ background: WHITE }).removeAlpha() : image;
  await pipeline.toFile(file);
  const meta = await sharp(file).metadata();
  console.log(`assets/${name} ${meta.width}x${meta.height}${meta.hasAlpha ? "" : " opaque"}`);
}

async function main() {
  mkdirSync(out, { recursive: true });
  // App Store and iOS home screen: opaque, square (iOS rounds it).
  await write(
    "icon.png",
    await tile({ canvas: 1024, ratio: 0.72, color: INK, background: WHITE }),
    { opaque: true },
  );
  // Android adaptive icon (108dp canvas, 72dp shown): the mark stays inside the
  // 66dp safe circle, at about the same visible size as on iOS.
  await write("adaptive-icon.png", await tile({ canvas: 1024, ratio: 0.48, color: INK }));
  await write(
    "adaptive-icon-monochrome.png",
    await tile({ canvas: 1024, ratio: 0.48, color: INK }),
  );
  // Splash: the mark alone, on white by day and on the dashboard's night ground.
  await write("splash-icon.png", await tile({ canvas: 512, ratio: 1, color: INK }));
  await write("splash-icon-dark.png", await tile({ canvas: 512, ratio: 1, color: LIGHT_MARK }));
  // Android status bar: white on transparent (the system tints it).
  await write("notification-icon.png", await tile({ canvas: 96, ratio: 0.78, color: WHITE }));
}

await main();

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { type Ciel, CIELS, cielMatter, cielPoster } from "./ciels";

// Every sky's poster is its still, the sharp 960 × 640 WebP the `sky-ciel-*` classes paint: the
// same picture under a live sky, still or once the runtime gives up.

const CIEL_NAMES = Object.keys(CIELS) as Ciel[];
const PUBLIC = new URL("../../public/", import.meta.url);

/** A lossy WebP's size, read off its VP8 frame header. */
const webpSize = (file: Buffer) => {
  assert.equal(file.toString("ascii", 0, 4), "RIFF");
  assert.equal(file.toString("ascii", 8, 16), "WEBPVP8 ");
  return { width: file.readUInt16LE(26) & 0x3fff, height: file.readUInt16LE(28) & 0x3fff };
};

test("the studio's fourteen skies", () => {
  assert.equal(CIEL_NAMES.length, 14);
});

test("each sky's poster is its still under textures/ciels, Terre cuite's in kebab case", () => {
  for (const ciel of CIEL_NAMES) {
    assert.equal(cielMatter(ciel).poster, cielPoster(ciel));
    assert.match(cielPoster(ciel), /^\/images\/textures\/ciels\/[a-z]+(-[a-z]+)*\.webp$/);
  }
  assert.equal(cielPoster("terreCuite"), "/images/textures/ciels/terre-cuite.webp");
  assert.equal(cielPoster("violet"), "/images/textures/ciels/violet.webp");
});

test("each poster is a 960 × 640 WebP the app serves", () => {
  for (const ciel of CIEL_NAMES) {
    const file = readFileSync(new URL(`.${cielPoster(ciel)}`, PUBLIC));
    assert.deepEqual(webpSize(file), { width: 960, height: 640 }, ciel);
  }
});

test("each still class paints the sky's poster", () => {
  const css = readFileSync(
    new URL("../../../../packages/ui/src/styles/globals.css", import.meta.url),
    "utf8",
  );
  for (const ciel of CIEL_NAMES) {
    assert.ok(css.includes(`--sky-image: url("${cielPoster(ciel)}");`), ciel);
  }
});

test("a loop given for one sky replaces its own pace", () => {
  assert.equal(cielMatter("violet").loop, 36);
  assert.equal(cielMatter("nuit").loop, 56);
  assert.equal(cielMatter("nuit", { loop: 58 }).loop, 58);
});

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

const CSS = readFileSync(
  new URL("../../../../packages/ui/src/styles/globals.css", import.meta.url),
  "utf8",
);

/** The declarations of the rule whose selector starts a line of globals.css. */
const ruleOf = (selector: string) => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const body = CSS.match(new RegExp(`\\n\\s*${escaped}\\s*\\{([^}]*)\\}`))?.[1];
  assert.ok(body, selector);
  return body.replace(/\/\*[\s\S]*?\*\//g, "");
};

test("each still class paints the sky's poster", () => {
  for (const ciel of CIEL_NAMES) {
    assert.ok(CSS.includes(`--sky-image: url("${cielPoster(ciel)}");`), ciel);
  }
});

test("a poster blur lies on the still and on a live sky's poster, never on its canvas", () => {
  // Unset by default: every other sky keeps no blur and no layer past its box.
  assert.doesNotMatch(ruleOf(".sky"), /--sky-poster-blur/);
  for (const poster of [".sky::before", ".matiere-poster"]) {
    const rule = ruleOf(poster);
    assert.match(rule, /inset: calc\(var\(--sky-poster-blur, 0px\) \* -2\);/, poster);
    assert.match(rule, /filter: blur\(var\(--sky-poster-blur\)\);/, poster);
  }
  // A live sky's own layer holds the veil alone, over the canvas: sharp, in its box.
  const veil = ruleOf(".sky[data-sky-live]::before");
  assert.match(veil, /inset: 0;/);
  assert.match(veil, /filter: none;/);
  assert.match(ruleOf(".matiere-poster"), /z-index: -2;/);
  assert.match(ruleOf("[data-matiere-ready] > [data-matiere-poster]"), /display: none;/);
});

test("a loop given for one sky replaces its own pace", () => {
  assert.equal(cielMatter("violet").loop, 36);
  assert.equal(cielMatter("nuit").loop, 56);
  assert.equal(cielMatter("nuit", { loop: 58 }).loop, 58);
});

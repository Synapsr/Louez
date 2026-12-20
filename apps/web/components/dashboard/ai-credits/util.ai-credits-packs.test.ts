import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { packSavingsPercent, packUnitCents, popularPackIndex } from "./util.ai-credits-packs";

const packs = [
  { credits: 100, priceCents: 1000 },
  { credits: 300, priceCents: 2700 },
  { credits: 1000, priceCents: 8000 },
];

describe("popularPackIndex", () => {
  test("the middle pack, the lower middle for an even count", () => {
    assert.equal(popularPackIndex(3), 1);
    assert.equal(popularPackIndex(4), 1);
    assert.equal(popularPackIndex(1), 0);
  });
  test("no pack at all stays on the first index", () => {
    assert.equal(popularPackIndex(0), 0);
  });
});

describe("packUnitCents", () => {
  test("price per credit, and nothing for an empty pack", () => {
    assert.equal(packUnitCents(packs[1]), 9);
    assert.equal(packUnitCents({ credits: 0, priceCents: 500 }), 0);
  });
});

describe("packSavingsPercent", () => {
  test("measured against the least favorable pack", () => {
    assert.equal(packSavingsPercent(packs[1], packs), 10);
    assert.equal(packSavingsPercent(packs[2], packs), 20);
  });
  test("the least favorable pack, or a saving under 1 %, shows none", () => {
    assert.equal(packSavingsPercent(packs[0], packs), null);
    assert.equal(
      packSavingsPercent({ credits: 1000, priceCents: 9960 }, [
        packs[0],
        { credits: 1000, priceCents: 9960 },
      ]),
      null,
    );
  });
  test("no packs or free packs: no saving", () => {
    assert.equal(packSavingsPercent(packs[0], []), null);
    assert.equal(
      packSavingsPercent({ credits: 10, priceCents: 0 }, [{ credits: 10, priceCents: 0 }]),
      null,
    );
  });
});

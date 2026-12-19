import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { seasonPriceDiff } from "./util.season-price-diff";

// Each season's tab says how far its price is from the base, as the season
// menu did: the seasons compare at a glance.
describe("seasonPriceDiff", () => {
  it("says a dearer season in whole percent", () => {
    assert.deepEqual(seasonPriceDiff("40", "50"), { percent: 25, isHigher: true });
  });

  it("says a cheaper season", () => {
    assert.deepEqual(seasonPriceDiff("40,00", "30"), { percent: 25, isHigher: false });
  });

  it("says nothing for the same price, a missing one or a rounding to 0 %", () => {
    assert.equal(seasonPriceDiff("40", "40"), null);
    assert.equal(seasonPriceDiff("", "40"), null);
    assert.equal(seasonPriceDiff("1000", "1001"), null);
  });
});

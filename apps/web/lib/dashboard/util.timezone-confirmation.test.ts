import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { shouldConfirmTimezone } from "./util.timezone-confirmation";

const NOW = new Date("2026-08-15T17:00:00Z");
const asks = (country: string, timezone: string, browserTimezone: string | null) =>
  shouldConfirmTimezone({ country, timezone, browserTimezone }, NOW);

describe("the time zone to confirm", () => {
  test("a country with several asks, whatever the browser says", () => {
    assert.equal(asks("US", "America/New_York", "America/Los_Angeles"), true);
    assert.equal(asks("US", "America/New_York", "America/New_York"), true);
    assert.equal(asks("US", "America/New_York", null), true);
  });

  test("a country with one asks only a browser on another clock overseas", () => {
    assert.equal(asks("FR", "Europe/Paris", "Indian/Reunion"), true);
    assert.equal(asks("FR", "Europe/Paris", "America/Martinique"), true);
    assert.equal(asks("FR", "Europe/Paris", "Europe/Paris"), false);
    assert.equal(asks("FR", "Europe/Paris", null), false);
    // On a trip abroad: not a zone of the country.
    assert.equal(asks("FR", "Europe/Paris", "America/New_York"), false);
  });
});

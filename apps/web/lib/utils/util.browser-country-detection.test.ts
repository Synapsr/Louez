import assert from "node:assert/strict";
import { afterEach, describe, test } from "node:test";

import { detectCountryFromBrowser, getBrowserTimezone } from "./util.browser-country-detection";

const runtimeTimezone = process.env.TZ;

/** The zone the browser reports. */
const browseFrom = (timezone: string) => {
  process.env.TZ = timezone;
};

afterEach(() => {
  if (runtimeTimezone === undefined) delete process.env.TZ;
  else process.env.TZ = runtimeTimezone;
});

describe("the country a browser is in", () => {
  test("every zone of a country says it, not only its main one", () => {
    browseFrom("America/Los_Angeles");
    assert.equal(getBrowserTimezone(), "America/Los_Angeles");
    const { country, source, timezone } = detectCountryFromBrowser();
    assert.deepEqual(
      { country, source, timezone },
      { country: "US", source: "timezone", timezone: "America/Los_Angeles" },
    );
  });

  test("an overseas territory says its country", () => {
    for (const [timezone, country] of [
      ["Indian/Reunion", "FR"],
      ["America/Martinique", "FR"],
      ["Pacific/Guam", "US"],
      ["Europe/Paris", "FR"],
    ] as const) {
      browseFrom(timezone);
      assert.equal(detectCountryFromBrowser().country, country, timezone);
    }
  });

  test("a zone of no country Louez serves leaves the choice to the language", () => {
    browseFrom("Africa/Nairobi");
    assert.notEqual(detectCountryFromBrowser().source, "timezone");
  });
});

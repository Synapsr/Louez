import assert from "node:assert/strict";
import { afterEach, describe, test } from "node:test";

import {
  detectCountryFromBrowser,
  detectStoreCountry,
  getBrowserTimezone,
} from "./util.browser-country-detection";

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

describe("the country a new store starts in", () => {
  test("the clock overrules an address it contradicts, as behind a VPN", () => {
    for (const [requestCountry, timezone, country] of [
      ["JP", "Asia/Shanghai", "CN"],
      ["US", "Europe/Paris", "FR"],
      ["FR", "America/Los_Angeles", "US"],
      // Reunion shares this clock, but an address in France is not there.
      ["FR", "Asia/Dubai", "AE"],
    ] as const) {
      browseFrom(timezone);
      assert.equal(detectStoreCountry(requestCountry), country, `${requestCountry} ${timezone}`);
    }
  });

  test("the address stands when the clock agrees, or runs like the country's own", () => {
    for (const [requestCountry, timezone] of [
      ["JP", "Asia/Tokyo"],
      ["US", "America/Los_Angeles"],
      ["FR", "Indian/Reunion"],
      ["BE", "Europe/Paris"],
      ["CH", "Europe/Berlin"],
      ["HK", "Asia/Shanghai"],
    ] as const) {
      browseFrom(timezone);
      assert.equal(detectStoreCountry(requestCountry), requestCountry, timezone);
    }
  });

  test("a clock of no country Louez serves says nothing against the address", () => {
    for (const timezone of ["UTC", "Atlantic/Reykjavik", "Africa/Nairobi"]) {
      browseFrom(timezone);
      assert.equal(detectStoreCountry("FR"), "FR", timezone);
    }
  });

  test("without an address, the browser says it", () => {
    browseFrom("Asia/Tokyo");
    assert.equal(detectStoreCountry(null), "JP");
  });
});

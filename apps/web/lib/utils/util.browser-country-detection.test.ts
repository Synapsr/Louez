import assert from "node:assert/strict";
import { afterEach, describe, test } from "node:test";

import { storeRegions } from "@louez/utils/store-regions";

import {
  detectCountryFromBrowser,
  detectStoreCountry,
  getBrowserTimezone,
} from "./util.browser-country-detection";

const everywhere = storeRegions({ cloud: false }).countries;
const cloud = storeRegions({ cloud: true }).countries;

const machineTimezone = process.env.TZ;

/** A visitor's browser: its languages, and the zone its clock is set to. */
const browser = (languages: string[], timeZone: string) => {
  Object.defineProperty(globalThis, "navigator", {
    value: { language: languages[0], languages },
    configurable: true,
  });
  process.env.TZ = timeZone;
};

afterEach(() => {
  if (machineTimezone === undefined) delete process.env.TZ;
  else process.env.TZ = machineTimezone;
});

test("a visitor's country is found by time zone, wherever the instance takes stores", () => {
  browser(["ru-RU", "ru"], "Europe/Moscow");
  assert.equal(detectCountryFromBrowser(everywhere).country, "RU");
});

test("every zone of a country says it, not only its main one", () => {
  browser(["fr"], "America/Los_Angeles");
  assert.equal(getBrowserTimezone(), "America/Los_Angeles");
  const { country, source, timezone } = detectCountryFromBrowser(cloud);
  assert.deepEqual(
    { country, source, timezone },
    { country: "US", source: "timezone", timezone: "America/Los_Angeles" },
  );
});

test("an overseas territory says its country, unless the instance offers it on its own", () => {
  for (const [timezone, onCloud, onItsOwn] of [
    ["Indian/Reunion", "FR", "FR"],
    ["America/Martinique", "FR", "FR"],
    ["Pacific/Tahiti", "FR", "PF"],
    ["Pacific/Guam", "US", "GU"],
    ["Europe/Paris", "FR", "FR"],
  ] as const) {
    browser(["en"], timezone);
    assert.equal(detectCountryFromBrowser(cloud).country, onCloud, timezone);
    assert.equal(detectCountryFromBrowser(everywhere).country, onItsOwn, timezone);
  }
});

test("a country the instance does not offer is never selected", () => {
  // The language alone used to select RU or ID, which the form could not save.
  browser(["ru"], "Europe/Moscow");
  assert.equal(detectCountryFromBrowser(cloud).country, "FR");
  browser(["id"], "Asia/Jakarta");
  assert.equal(detectCountryFromBrowser(cloud).country, "FR");
});

test("the next language names the country when the first one's is not offered", () => {
  browser(["ru-RU", "de-DE"], "Europe/Moscow");
  assert.equal(detectCountryFromBrowser(cloud).country, "DE");
});

test("a zone under its former name is the same zone", () => {
  browser(["en"], "Asia/Calcutta");
  assert.equal(detectCountryFromBrowser(cloud).country, "IN");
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
      browser(["en"], timezone);
      assert.equal(
        detectStoreCountry(requestCountry, cloud),
        country,
        `${requestCountry} ${timezone}`,
      );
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
      browser(["en"], timezone);
      assert.equal(detectStoreCountry(requestCountry, cloud), requestCountry, timezone);
    }
  });

  test("a clock of no country the instance offers says nothing against the address", () => {
    for (const timezone of ["UTC", "Atlantic/Reykjavik", "Europe/Moscow"]) {
      browser(["en"], timezone);
      assert.equal(detectStoreCountry("FR", cloud), "FR", timezone);
    }
  });

  test("without an address, the browser says it", () => {
    browser(["en"], "Asia/Tokyo");
    assert.equal(detectStoreCountry(null, cloud), "JP");
  });
});

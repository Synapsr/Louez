import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { getCountryTimezones } from "@louez/utils/country-timezone";

import { getTimezoneLabelParts, matchesTimezoneSearch } from "./util.timezone-label";

// 10:42 in Los Angeles, 19:42 in Paris, 21:42 in Réunion.
const NOW = new Date("2026-08-15T17:42:00Z");
/** Intl sets no-break spaces, which changes with its version. */
const label = (...args: Parameters<typeof getTimezoneLabelParts>) => {
  const { name, detail } = getTimezoneLabelParts(...args);
  return `${name}${detail}`.replace(/\s/g, " ");
};

describe("a time zone's label", () => {
  test("names the zone, the place and the time there now", () => {
    const losAngeles = { timezone: "America/Los_Angeles", territory: null };
    assert.equal(label(losAngeles, "en", NOW), "Pacific Time, Los Angeles (10:42 AM)");
    assert.match(label(losAngeles, "fr", NOW), /^Heure .*, Los Angeles \(10:42\)$/);
    assert.match(
      label({ timezone: "Europe/Paris", territory: null }, "fr", NOW),
      /, Paris \(19:42\)$/,
    );
  });

  test("names an overseas territory, once", () => {
    assert.match(
      label({ timezone: "America/Martinique", territory: "MQ" }, "fr", NOW),
      /, Martinique \(13:42\)$/,
    );
    const reunion = label({ timezone: "Indian/Reunion", territory: "RE" }, "en", NOW);
    assert.equal(reunion.match(/R[eé]union/g)?.length, 1, reunion);
    assert.match(reunion, /\(9:42 PM\)$/);
  });

  test("tells a country's zones apart, in every language", () => {
    for (const locale of [
      "fr",
      "en",
      "it",
      "nl",
      "pt",
      "de",
      "es",
      "pl",
      "zh",
      "ja",
      "ru",
      "id",
      "ko",
    ]) {
      for (const country of ["US", "FR", "AU", "GB"]) {
        const labels = getCountryTimezones(country).map((zone) => label(zone, locale, NOW));
        assert.equal(new Set(labels).size, labels.length, `${country} in ${locale}`);
      }
    }
  });

  test("a zone the runtime does not know keeps its place", () => {
    assert.equal(
      label({ timezone: "Mars/Olympus_Mons", territory: null }, "en", NOW),
      "Olympus Mons",
    );
  });
});

describe("searching a country's time zones", () => {
  const search = (country: string, query: string, locale = "fr") =>
    getCountryTimezones(country)
      .filter((zone) => matchesTimezoneSearch(zone, query, locale, NOW))
      .map(({ timezone }) => timezone);

  test("finds a city, whatever the case", () => {
    for (const query of ["Los Angeles", "los angeles", "LOS ANG", " angeles  los "]) {
      assert.deepEqual(search("US", query), ["America/Los_Angeles"], query);
    }
    assert.deepEqual(search("FR", "paris"), ["Europe/Paris"]);
  });

  test("finds a territory, with or without its accents", () => {
    for (const query of ["Réunion", "Reunion", "RÉUNION", "Re\u0301union"]) {
      assert.deepEqual(search("FR", query), ["Indian/Reunion"], query);
    }
    assert.deepEqual(search("FR", "guadeloupe"), ["America/Guadeloupe"]);
    assert.deepEqual(search("FR", "polynesie"), [
      "Pacific/Tahiti",
      "Pacific/Marquesas",
      "Pacific/Gambier",
    ]);
  });

  test("finds a zone by its name in the reader's language", () => {
    assert.ok(search("US", "pacific", "en").includes("America/Los_Angeles"));
    assert.ok(search("US", "pacifique").includes("America/Los_Angeles"));
    assert.equal(search("US", "pacific", "en").includes("America/New_York"), false);
  });

  test("finds an IANA name, as written or in part", () => {
    assert.deepEqual(search("US", "America/Los_Angeles"), ["America/Los_Angeles"]);
    assert.deepEqual(search("US", "los_angeles"), ["America/Los_Angeles"]);
    assert.deepEqual(search("FR", "Indian/Reunion"), ["Indian/Reunion"]);
  });

  test("finds a city that shares the clock of another", () => {
    assert.deepEqual(search("US", "Detroit"), ["America/New_York"]);
    assert.deepEqual(search("AU", "melbourne"), ["Australia/Sydney"]);
  });

  test("keeps every zone without a query, none for a place elsewhere", () => {
    assert.equal(search("US", "").length, getCountryTimezones("US").length);
    assert.equal(search("US", "  ").length, getCountryTimezones("US").length);
    assert.deepEqual(search("US", "Paris"), []);
    assert.deepEqual(search("US", "los paris"), []);
  });
});

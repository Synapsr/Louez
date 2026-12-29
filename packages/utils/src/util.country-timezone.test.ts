import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { SUPPORTED_COUNTRIES } from "./countries";
import { COUNTRY_TERRITORIES, COUNTRY_TIMEZONES, TIMEZONE_ALIASES } from "./country-timezones";
import {
  getCountryTimezones,
  getSameClockTimezones,
  getTimezoneForCountry,
  isSameTimezone,
  resolveCountryTimezone,
  suggestCountryTimezone,
} from "./util.country-timezone";

const localTime = (timezone: string, instant: Date): string =>
  instant.toLocaleString("en-GB", { timeZone: timezone });

describe("country time zones", () => {
  it("covers every ISO country somebody lives in", () => {
    // 249 codes, less Bouvet Island and Heard Island, and Kosovo.
    assert.equal(Object.keys(COUNTRY_TIMEZONES).length, 248);
    for (const { code } of SUPPORTED_COUNTRIES) assert.ok(COUNTRY_TIMEZONES[code], code);
    for (const code of Object.values(COUNTRY_TERRITORIES).flat()) {
      assert.ok(COUNTRY_TIMEZONES[code], code);
    }
  });

  it("only names zones the runtime knows, and groups those that share a clock", () => {
    const instants = [
      new Date("2026-01-15T12:00:00Z"),
      new Date("2026-04-15T12:00:00Z"),
      new Date("2026-07-15T12:00:00Z"),
      new Date("2026-10-15T12:00:00Z"),
    ];
    for (const zones of Object.values(COUNTRY_TIMEZONES).flat()) {
      for (const instant of instants) {
        assert.equal(new Set(zones.map((zone) => localTime(zone, instant))).size, 1, zones[0]);
      }
    }
  });

  it("points each former name at a zone of the table, on the same clock", () => {
    const zones = new Set(Object.values(COUNTRY_TIMEZONES).flat(2));
    const instant = new Date("2026-07-15T12:00:00Z");
    for (const [alias, zone] of Object.entries(TIMEZONE_ALIASES)) {
      assert.ok(zones.has(zone), zone);
      assert.equal(localTime(alias, instant), localTime(zone, instant), alias);
    }
  });

  it("keeps the main zone of a country whatever its territories", () => {
    assert.equal(getTimezoneForCountry("FR"), "Europe/Paris");
    assert.equal(getTimezoneForCountry("US"), "America/New_York");
    assert.equal(getTimezoneForCountry("DK"), "Europe/Copenhagen");
    assert.equal(getTimezoneForCountry("ID"), "Asia/Jakarta");
    assert.equal(getTimezoneForCountry("RE"), "Indian/Reunion");
    assert.equal(getTimezoneForCountry("XX"), "UTC");
  });

  it("accepts a zone of the country or of its territories, and no other", () => {
    assert.equal(resolveCountryTimezone("US", "America/Los_Angeles"), "America/Los_Angeles");
    assert.equal(resolveCountryTimezone("US", "America/Detroit"), "America/Detroit");
    assert.equal(resolveCountryTimezone("US", "America/Puerto_Rico"), "America/Puerto_Rico");
    assert.equal(resolveCountryTimezone("FR", "Indian/Reunion"), "Indian/Reunion");
    assert.equal(resolveCountryTimezone("FR", "America/Los_Angeles"), null);
    assert.equal(resolveCountryTimezone("US", "Mars/Olympus_Mons"), null);
    assert.equal(resolveCountryTimezone("XX", "Europe/Paris"), null);
    assert.equal(resolveCountryTimezone("FR", null), null);
  });

  it("suggests the browser's zone when the country has it, else the main one", () => {
    assert.equal(suggestCountryTimezone("US", "America/Los_Angeles"), "America/Los_Angeles");
    assert.equal(suggestCountryTimezone("FR", "Indian/Reunion"), "Indian/Reunion");
    // Some browsers still report former names.
    assert.equal(suggestCountryTimezone("VN", "Asia/Saigon"), "Asia/Ho_Chi_Minh");
    assert.equal(suggestCountryTimezone("US", "Europe/Paris"), "America/New_York");
    assert.equal(suggestCountryTimezone("US", null), "America/New_York");
  });

  it("reads a former name as the zone it became", () => {
    assert.equal(
      resolveCountryTimezone("AR", "America/Buenos_Aires"),
      "America/Argentina/Buenos_Aires",
    );
    assert.equal(resolveCountryTimezone("IN", "Asia/Calcutta"), "Asia/Kolkata");
    assert.equal(isSameTimezone("Asia/Saigon", "Asia/Ho_Chi_Minh"), true);
    assert.equal(isSameTimezone("Asia/Saigon", "Asia/Bangkok"), false);
  });

  it("offers one choice per clock", () => {
    assert.deepEqual(getCountryTimezones("DE"), [{ timezone: "Europe/Berlin", territory: null }]);
    assert.deepEqual(
      getCountryTimezones("US").map(({ timezone }) => timezone),
      [
        "America/New_York",
        "America/Chicago",
        "America/Denver",
        "America/Phoenix",
        "America/Los_Angeles",
        "America/Anchorage",
        "America/Adak",
        "Pacific/Honolulu",
        "America/Puerto_Rico",
        "America/St_Thomas",
        "Pacific/Guam",
        "Pacific/Saipan",
        "Pacific/Pago_Pago",
      ],
    );
  });

  it("names a clock after the zone already chosen", () => {
    const timezones = getCountryTimezones("US", "America/Detroit").map(({ timezone }) => timezone);
    assert.equal(timezones[0], "America/Detroit");
    assert.equal(timezones.includes("America/New_York"), false);
  });

  it("finds the zones that share a clock", () => {
    assert.ok(getSameClockTimezones("America/New_York").includes("America/Detroit"));
    assert.deepEqual(
      getSameClockTimezones("America/Detroit"),
      getSameClockTimezones("America/New_York"),
    );
    assert.equal(getSameClockTimezones("America/New_York").includes("America/Chicago"), false);
    assert.deepEqual(getSameClockTimezones("Asia/Calcutta"), ["Asia/Kolkata"]);
    assert.deepEqual(getSameClockTimezones("Mars/Olympus_Mons"), ["Mars/Olympus_Mons"]);
  });

  it("says which territory a zone is in", () => {
    const territories = new Map(
      getCountryTimezones("FR").map(({ timezone, territory }) => [timezone, territory]),
    );
    assert.equal(territories.get("Europe/Paris"), null);
    assert.equal(territories.get("America/Martinique"), "MQ");
    assert.equal(territories.get("Pacific/Tahiti"), "PF");
  });
});

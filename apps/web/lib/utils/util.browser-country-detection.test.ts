import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import { storeRegions } from "@louez/utils/store-regions";

import { detectCountryFromBrowser } from "./util.browser-country-detection";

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

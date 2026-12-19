import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { DASHBOARD_MESSAGES } from "./dashboard-messages";
import { LOCALES, resolveLocale, stringsFor, supportedLocale } from "./locales";
import { NATIVE_MESSAGES } from "./native-messages";

describe("supportedLocale", () => {
  it("reads the language of a tag", () => {
    assert.equal(supportedLocale("pt-BR"), "pt");
    assert.equal(supportedLocale("zh_Hant_TW"), "zh");
    assert.equal(supportedLocale(" EN "), "en");
    assert.equal(supportedLocale("in-ID"), "id");
    assert.equal(supportedLocale("sv-SE"), null);
    assert.equal(supportedLocale(""), null);
    assert.equal(supportedLocale(null), null);
  });
});

describe("resolveLocale", () => {
  it("follows the dashboard first", () => {
    assert.equal(resolveLocale("de", ["fr-FR"]), "de");
  });

  it("uses the phone's languages before any page", () => {
    assert.equal(resolveLocale(null, ["sv-SE", "es-ES", "en-US"]), "es");
  });

  it("falls back on the phone when the page's language is unknown", () => {
    assert.equal(resolveLocale("sv", ["ja-JP"]), "ja");
  });

  it("speaks French when nothing matches", () => {
    assert.equal(resolveLocale(null, []), "fr");
    assert.equal(resolveLocale("xx", ["sv-SE"]), "fr");
  });
});

describe("strings", () => {
  it("are complete in every language", () => {
    const dashboardKeys = Object.keys(DASHBOARD_MESSAGES.fr).sort();
    const nativeKeys = Object.keys(NATIVE_MESSAGES.fr).sort();
    for (const locale of LOCALES) {
      assert.deepEqual(Object.keys(DASHBOARD_MESSAGES[locale]).sort(), dashboardKeys, locale);
      assert.deepEqual(Object.keys(NATIVE_MESSAGES[locale]).sort(), nativeKeys, locale);
      for (const value of Object.values(stringsFor(locale)))
        assert.ok(value.trim().length > 0, locale);
    }
  });

  it("never point to buying elsewhere in the purchase alert (App Store 3.1.3, Play payments)", () => {
    for (const locale of LOCALES) {
      const { purchaseTitle, purchaseBody } = NATIVE_MESSAGES[locale];
      assert.doesNotMatch(`${purchaseTitle} ${purchaseBody}`, /Louez|https?:|www\./, locale);
    }
  });

  it("reuse the dashboard's own words", () => {
    assert.equal(stringsFor("fr").newReservation, "Nouvelle réservation");
    assert.equal(stringsFor("en").reservations, "Reservations");
  });
});

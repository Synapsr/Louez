import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { createTranslator } from "next-intl";

import { formatDistance } from "@louez/utils";

import { locales } from "@/i18n/config";

import { deliveryPriceLabel } from "./util.delivery-price-label";

const labelIn = (locale: string) => {
  const messages = JSON.parse(
    readFileSync(new URL(`../../messages/${locale}.json`, import.meta.url), "utf8"),
  );
  const t = createTranslator({ locale, messages, namespace: "storefront.checkout" });
  return (price: Parameters<typeof deliveryPriceLabel>[0], unit: "km" | "mi" = "km") =>
    deliveryPriceLabel(price, {
      t: (key, values) => t(key, values),
      formatMoney: (amount) => `€${amount.toFixed(2)}`,
      formatDistance: (distance) => formatDistance(distance, unit, locale),
      unitLabel: unit,
    }).replaceAll(/[\u00a0\u202f]/g, " ");
};

test("each price in English, in kilometres and in miles", () => {
  const label = labelIn("en");
  assert.equal(label({ kind: "included" }), "Included");
  assert.equal(label({ kind: "free" }), "Free");
  assert.equal(label({ kind: "freeDistance", distance: 10 }), "First 10 km free");
  assert.equal(label({ kind: "freeDistance", distance: 6 }, "mi"), "First 6 mi free");
  assert.equal(label({ kind: "flat", fee: 12 }), "€12.00");
  assert.equal(label({ kind: "rate", pricePerUnit: 1.5 }), "€1.50/km");
  assert.equal(label({ kind: "rate", pricePerUnit: 2 }, "mi"), "€2.00/mi");
});

test("a distance offered agrees in number in French", () => {
  const label = labelIn("fr");
  assert.equal(label({ kind: "freeDistance", distance: 10 }), "10 km offerts");
  assert.equal(label({ kind: "freeDistance", distance: 6 }, "mi"), "6 mi offerts");
  assert.equal(label({ kind: "freeDistance", distance: 1 }), "1 km offert");
  assert.equal(label({ kind: "freeDistance", distance: 1.5 }), "1,5 km offert");
});

test("every language says the distance offered, in its unit", () => {
  for (const locale of locales) {
    const label = labelIn(locale);
    for (const unit of ["km", "mi"] as const) {
      const said = label({ kind: "freeDistance", distance: 10 }, unit);
      const distance = formatDistance(10, unit, locale).replaceAll(/[\u00a0\u202f]/g, " ");
      assert.ok(said.includes(distance), `${locale}: ${said}`);
      assert.ok(said.length > distance.length, `${locale}: ${said}`);
    }
  }
});

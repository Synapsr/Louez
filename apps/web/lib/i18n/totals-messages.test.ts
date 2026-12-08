import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { createTranslator } from "next-intl";

import { locales } from "@/i18n/config";

// The totals and places a reservation states, on every surface: the
// customer's e-mails, account and contract, and the store's dashboard. Each
// label exists in every language, and the tax rate survives translation.

// Read as the app reads them, untyped: the namespaces differ from one file to the other.
const read = (path: string) =>
  JSON.parse(readFileSync(new URL(`../../messages/${path}`, import.meta.url), "utf8"));

const SURFACES: Array<{ file: (locale: string) => string; namespace: string; keys: string[] }> = [
  {
    file: (locale) => `emails/${locale}.json`,
    namespace: "common",
    keys: [
      "subtotal",
      "subtotalExclTax",
      "subtotalInclTax",
      "discount",
      "deliveryFee",
      "totalExclTax",
      "taxAmount",
      "taxAmountNoRate",
      "totalToPay",
      "includedExclTax",
      "includedTax",
      "includedTaxNoRate",
      "deposit",
      "pickupAddress",
      "returnAddress",
      "pickupAndReturnAddress",
      "deliveryAddress",
      "collectionAddress",
      "deliveryAndCollectionAddress",
    ],
  },
  {
    file: (locale) => `${locale}.json`,
    namespace: "storefront.account",
    keys: [
      "subtotalRental",
      "subtotalExclTax",
      "discount",
      "deliveryFee",
      "totalExclTax",
      "taxLine",
      "taxLineNoRate",
      "total",
      "includedExclTax",
      "includedTax",
      "includedTaxNoRate",
    ],
  },
  {
    file: (locale) => `${locale}.json`,
    namespace: "dashboard.reservations",
    keys: [
      "subtotalRental",
      "subtotalExclTax",
      "subtotalInclTax",
      "promoDiscount",
      "deliveryFeeLabel",
      "totalExclTax",
      "taxLine",
      "taxLineNoRate",
      "totalAmount",
      "totalInclTax",
      "includedExclTax",
      "includedTax",
      "includedTaxNoRate",
      "totalDeposit",
    ],
  },
  {
    file: (locale) => `${locale}.json`,
    namespace: "contract.totals",
    keys: [
      "subtotal",
      "subtotalHT",
      "subtotalTTC",
      "discount",
      "deliveryFee",
      "totalHT",
      "tax",
      "taxNoRate",
      "total",
      "totalTTC",
      "includedHT",
      "includedTax",
      "includedTaxNoRate",
      "deposit",
    ],
  },
];

const WITH_RATE = new Set(["taxAmount", "taxLine", "tax", "includedTax"]);

for (const locale of locales) {
  test(`${locale}: every totals and places label, the tax rate kept`, () => {
    for (const { file, namespace, keys } of SURFACES) {
      const t = createTranslator({
        locale,
        messages: read(file(locale)),
        namespace,
        onError: (error) => {
          throw error;
        },
      });
      for (const key of keys) {
        assert.ok(t.has(key), `${locale} ${namespace}.${key} is missing`);
        if (WITH_RATE.has(key)) {
          assert.ok(
            t(key, { rate: "RATE" }).includes("RATE"),
            `${locale} ${namespace}.${key} drops {rate}`,
          );
        } else {
          assert.ok(t(key).trim(), `${locale} ${namespace}.${key} is empty`);
        }
      }
    }
  });
}

test("the thirteen languages", () => {
  assert.equal(locales.length, 13);
});

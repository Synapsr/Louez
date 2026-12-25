import assert from "node:assert/strict";
import { describe, test } from "node:test";

import en from "@/messages/en.json";
import fr from "@/messages/fr.json";

import { getContractTotalsRows } from "./util.contract-totals";

// 390.00 of lines, 10.00 off, 154.24 of delivery, a deposit of 500.00.
const delivered = {
  subtotalAmount: "390.00",
  discountAmount: "10.00",
  deliveryFee: "154.24",
  depositAmount: "500.00",
};

const rowsOf = (
  reservation: Parameters<typeof getContractTotalsRows>[0],
  messages: typeof fr = fr,
  formatLocale = "fr-FR",
) =>
  getContractTotalsRows(reservation, messages.contract.totals, formatLocale).map(
    ({ label, amount }) => [label, amount],
  );

describe("the contract's totals", () => {
  test("prices with tax: the delivery fee before the total, the tax it includes after", () => {
    assert.deepEqual(
      rowsOf({
        ...delivered,
        totalAmount: "534.24",
        subtotalExclTax: "445.20",
        taxAmount: "89.04",
        taxRate: "20.00",
        taxDisplayMode: "inclusive",
      }),
      [
        ["Sous-total TTC", 390],
        ["Remise", -10],
        ["Frais de livraison", 154.24],
        ["Total TTC", 534.24],
        ["dont HT", 445.2],
        ["dont TVA (20%)", 89.04],
        ["Caution", 500],
      ],
    );
  });

  test("a free delivery reads as such, in every language, and never as changed", () => {
    for (const [locale, messages] of [
      ["fr-FR", fr],
      ["en-US", en],
    ] as const) {
      const rows = getContractTotalsRows(
        {
          subtotalAmount: "390.00",
          totalAmount: "390.00",
          deliveryFee: "0.00",
          outboundMethod: "address",
        },
        messages.contract.totals,
        locale,
      );
      assert.deepEqual(
        rows.map(({ kind, value }) => [kind, value]),
        [
          ["itemsSubtotal", undefined],
          ["deliveryFee", messages.contract.totals.free],
          ["total", undefined],
        ],
      );
    }
  });

  test("prices before tax: every line adds up to the total before tax, then the tax", () => {
    assert.deepEqual(
      rowsOf({
        ...delivered,
        totalAmount: "641.09",
        subtotalExclTax: "534.24",
        taxAmount: "106.85",
        taxRate: "20.00",
        taxDisplayMode: "exclusive",
      }),
      [
        ["Sous-total HT", 390],
        ["Remise", -10],
        ["Frais de livraison", 154.24],
        ["Total HT", 534.24],
        ["TVA (20%)", 106.85],
        ["Total TTC", 641.09],
        ["Caution", 500],
      ],
    );
  });

  test("no tax: no tax wording at all", () => {
    assert.deepEqual(rowsOf({ ...delivered, totalAmount: "534.24" }), [
      ["Sous-total", 390],
      ["Remise", -10],
      ["Frais de livraison", 154.24],
      ["Total", 534.24],
      ["Caution", 500],
    ]);
  });

  test("a reduced rate is written as the locale writes it", () => {
    const reduced = {
      subtotalAmount: "105.50",
      totalAmount: "105.50",
      depositAmount: "0.00",
      subtotalExclTax: "100.00",
      taxAmount: "5.50",
      taxRate: "5.50",
      taxDisplayMode: "inclusive" as const,
    };
    assert.deepEqual(rowsOf(reduced, en, "en-GB").at(-1), ["of which VAT (5.5%)", 5.5]);
    assert.deepEqual(rowsOf(reduced).at(-1), ["dont TVA (5,5%)", 5.5]);
  });

  test("no rate named when the tax is not the reservation's rate of the part before tax", () => {
    // The store's rate is 20 %, the product is taxed at 5 %.
    const productRate = {
      subtotalAmount: "100.00",
      totalAmount: "105.00",
      depositAmount: "0.00",
      subtotalExclTax: "100.00",
      taxAmount: "5.00",
      taxRate: "20.00",
    };
    assert.deepEqual(rowsOf({ ...productRate, taxDisplayMode: "exclusive" }), [
      ["Sous-total HT", 100],
      ["TVA", 5],
      ["Total TTC", 105],
    ]);
    assert.deepEqual(
      rowsOf({ ...productRate, subtotalAmount: "105.00", taxDisplayMode: "inclusive" }).at(-1),
      ["dont TVA", 5],
    );
  });

  test("a discount the engine capped: the total alone", () => {
    assert.deepEqual(
      rowsOf({
        subtotalAmount: "120.00",
        discountAmount: "110.00",
        totalAmount: "20.00",
        depositAmount: "0.00",
      }),
      [["Total", 20]],
    );
  });

  test("nothing to add: the total alone", () => {
    assert.deepEqual(
      rowsOf({ subtotalAmount: "20.00", totalAmount: "20.00", depositAmount: "0.00" }),
      [["Total", 20]],
    );
  });
});

import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  formatTaxRate,
  getReservationTotalsRows,
  toReservationTotalsAmounts,
  type ReservationTotalsAmounts,
  type ReservationTotalsRow,
} from "./util.reservation-totals-rows";

const cents = (amount: number) => Math.round(amount * 100);

/** Every row above a total adds up to it, from top to bottom. */
const assertAddsUp = ({ rows }: { rows: ReservationTotalsRow[] }) => {
  let running = 0;
  for (const row of rows) {
    if (row.kind === "itemsSubtotal") running = row.amount;
    else if (row.kind === "discount" || row.kind === "deliveryFee" || row.kind === "tax") {
      running += row.amount;
    } else if (row.kind === "totalExclTax" || row.kind === "total") {
      assert.equal(cents(row.amount), cents(running), `${row.kind} is the sum above it`);
    }
  }
};

const kinds = ({ rows }: { rows: ReservationTotalsRow[] }) => rows.map((row) => row.kind);

describe("getReservationTotalsRows", () => {
  // Lines of 390.00, 10.00 off, a delivery fee of 154.24, a deposit of 500.00.
  const lines = {
    subtotalAmount: 390,
    discountAmount: 10,
    deliveryFee: 154.24,
    depositAmount: 500,
  };

  test("no tax: items, discount, delivery fee, total, then the deposit apart", () => {
    const layout = getReservationTotalsRows({ ...lines, totalAmount: 534.24 });
    assert.equal(layout.mode, "untaxed");
    assert.deepEqual(layout.rows, [
      { kind: "itemsSubtotal", amount: 390 },
      { kind: "discount", amount: -10 },
      { kind: "deliveryFee", amount: 154.24 },
      { kind: "total", amount: 534.24 },
      { kind: "deposit", amount: 500 },
    ]);
    assertAddsUp(layout);
  });

  test("prices with tax: the total first, then the tax it includes beneath it", () => {
    // 534.24 tax included at 20 %: 445.20 before tax, 89.04 of tax, delivery included.
    const layout = getReservationTotalsRows({
      ...lines,
      totalAmount: 534.24,
      subtotalExclTax: 445.2,
      taxAmount: 89.04,
      taxDisplayMode: "inclusive",
    });
    assert.equal(layout.mode, "inclusive");
    assert.deepEqual(kinds(layout), [
      "itemsSubtotal",
      "discount",
      "deliveryFee",
      "total",
      "includedExclTax",
      "includedTax",
      "deposit",
    ]);
    assertAddsUp(layout);
    const split = layout.rows.filter((row) => row.kind.startsWith("included"));
    assert.equal(cents(split[0].amount + split[1].amount), cents(534.24), "the split is the total");
  });

  test("prices before tax: items, discount, delivery fee, total before tax, tax, total", () => {
    // 534.24 before tax, 106.85 of tax at 20 %: 641.09 to pay.
    const layout = getReservationTotalsRows({
      ...lines,
      totalAmount: 641.09,
      subtotalExclTax: 534.24,
      taxAmount: 106.85,
      taxDisplayMode: "exclusive",
    });
    assert.equal(layout.mode, "exclusive");
    assert.deepEqual(layout.rows, [
      { kind: "itemsSubtotal", amount: 390 },
      { kind: "discount", amount: -10 },
      { kind: "deliveryFee", amount: 154.24 },
      { kind: "totalExclTax", amount: 534.24 },
      { kind: "tax", amount: 106.85 },
      { kind: "total", amount: 641.09 },
      { kind: "deposit", amount: 500 },
    ]);
    assertAddsUp(layout);
  });

  test("the tax split is never above the delivery fee it includes", () => {
    for (const taxDisplayMode of ["inclusive", "exclusive"] as const) {
      const order = kinds(
        getReservationTotalsRows({
          ...lines,
          totalAmount: 641.09,
          subtotalExclTax: 534.24,
          taxAmount: 106.85,
          taxDisplayMode,
        }),
      );
      const fee = order.indexOf("deliveryFee");
      for (const kind of ["totalExclTax", "tax", "includedExclTax", "includedTax"] as const) {
        if (order.includes(kind))
          assert.ok(order.indexOf(kind) > fee, `${taxDisplayMode}: ${kind}`);
      }
    }
  });

  test("without a discount, a delivery fee or a tax, the total alone", () => {
    assert.deepEqual(getReservationTotalsRows({ subtotalAmount: 120, totalAmount: 120 }).rows, [
      { kind: "total", amount: 120 },
    ]);
  });

  test("a delivery fee alone, or a discount alone, shows the items it adds to", () => {
    const delivered = getReservationTotalsRows({
      subtotalAmount: 120,
      deliveryFee: 15,
      totalAmount: 135,
    });
    assert.deepEqual(kinds(delivered), ["itemsSubtotal", "deliveryFee", "total"]);
    assertAddsUp(delivered);
    const discounted = getReservationTotalsRows({
      subtotalAmount: 120,
      discountAmount: 20,
      totalAmount: 100,
    });
    assert.deepEqual(kinds(discounted), ["itemsSubtotal", "discount", "total"]);
    assertAddsUp(discounted);
  });

  test("prices before tax with no discount nor fee: no total before tax repeating the items", () => {
    const layout = getReservationTotalsRows({
      subtotalAmount: 100,
      totalAmount: 120,
      subtotalExclTax: 100,
      taxAmount: 20,
      taxDisplayMode: "exclusive",
    });
    assert.deepEqual(kinds(layout), ["itemsSubtotal", "tax", "total"]);
    assertAddsUp(layout);
  });

  test("prices with tax and no discount nor fee: items, total, then what it includes", () => {
    const layout = getReservationTotalsRows({
      subtotalAmount: 120,
      totalAmount: 120,
      subtotalExclTax: 100,
      taxAmount: 20,
      taxDisplayMode: "inclusive",
    });
    assert.deepEqual(kinds(layout), ["itemsSubtotal", "total", "includedExclTax", "includedTax"]);
  });

  test("a reservation that recorded no mode is read from its amounts", () => {
    const amounts: ReservationTotalsAmounts = {
      subtotalAmount: 100,
      deliveryFee: 10,
      subtotalExclTax: 110,
      taxAmount: 22,
      totalAmount: 132,
      taxDisplayMode: null,
    };
    assert.equal(getReservationTotalsRows(amounts).mode, "exclusive");
    assert.equal(
      getReservationTotalsRows({
        ...amounts,
        subtotalExclTax: 91.67,
        taxAmount: 18.33,
        totalAmount: 110,
      }).mode,
      "inclusive",
    );
  });

  test("a tax with no split stored derives the part before tax from the total", () => {
    const layout = getReservationTotalsRows({
      subtotalAmount: 120,
      totalAmount: 120,
      taxAmount: 20,
      taxDisplayMode: "inclusive",
    });
    assert.deepEqual(layout.rows.at(-2), { kind: "includedExclTax", amount: 100 });
  });

  test("zero, negative and missing amounts show no row", () => {
    const layout = getReservationTotalsRows({
      subtotalAmount: 50,
      totalAmount: 50,
      discountAmount: 0,
      deliveryFee: -3,
      depositAmount: null,
      taxAmount: 0,
      subtotalExclTax: 50,
    });
    assert.deepEqual(kinds(layout), ["total"]);
    assert.equal(layout.mode, "untaxed");
  });
});

describe("toReservationTotalsAmounts", () => {
  test("reads a stored row's decimal strings, nothing for what it lacks", () => {
    assert.deepEqual(
      toReservationTotalsAmounts({
        subtotalAmount: "390.00",
        totalAmount: 534.24,
        discountAmount: "0.00",
        deliveryFee: "154.24",
        depositAmount: "500.00",
        subtotalExclTax: null,
        taxAmount: undefined,
        taxRate: "20.00",
        taxDisplayMode: "inclusive",
      }),
      {
        subtotalAmount: 390,
        totalAmount: 534.24,
        discountAmount: 0,
        deliveryFee: 154.24,
        depositAmount: 500,
        subtotalExclTax: null,
        taxAmount: null,
        taxRate: 20,
        taxDisplayMode: "inclusive",
      },
    );
  });
});

describe("formatTaxRate", () => {
  test("writes the rate as the locale does, without trailing zeros", () => {
    assert.equal(formatTaxRate(20, "fr-FR"), "20");
    assert.equal(formatTaxRate(5.5, "fr-FR"), "5,5");
    assert.equal(formatTaxRate(5.5, "en-US"), "5.5");
    assert.equal(formatTaxRate(null, "en-US"), "0");
  });
});

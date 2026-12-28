import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { describe, mock, test } from "node:test";

import type { InvoiceLineSnapshot } from "@louez/types";

import type { InvoicedLateFee } from "./late-fee-rates";

// The workspace packages are CommonJS to the ESM loader: their named exports
// are handed over through require.
const require = createRequire(import.meta.url);
mock.module("@louez/utils", { namedExports: require("@louez/utils") });

const { billedAboveOwed, lateFeeRatesToInvoice, shareLateFeeByRate } =
  await import("./late-fee-rates");

const line = (taxRate: string, totalInclTax: string): InvoiceLineSnapshot => {
  const total = Number(totalInclTax);
  const net = (total / (1 + Number(taxRate) / 100)).toFixed(2);
  return {
    id: `charge:late_fee:${taxRate}`,
    description: "Late fees",
    quantity: "1",
    unitPriceExclTax: net,
    totalExclTax: net,
    taxRate,
    taxAmount: (total - Number(net)).toFixed(2),
    totalInclTax,
  };
};
const invoice = (
  lines: InvoiceLineSnapshot[],
  since: Partial<InvoicedLateFee> = {},
): InvoicedLateFee => ({ lines, credited: [], toCredit: 0, ...since });

describe("the rates a late fee payment is invoiced at", () => {
  const owed = [
    { taxRate: "20.00", amount: "10.00" },
    { taxRate: "5.50", amount: "10.00" },
  ];

  test("what an earlier payment's invoice billed is billed no more", () => {
    assert.deepEqual(lateFeeRatesToInvoice(owed, []), [
      { taxRate: "5.50", amount: "10.00" },
      { taxRate: "20.00", amount: "10.00" },
    ]);
    assert.deepEqual(lateFeeRatesToInvoice(owed, [invoice([line("20.00", "10.00")])]), [
      { taxRate: "5.50", amount: "10.00" },
    ]);
    assert.deepEqual(lateFeeRatesToInvoice(owed, [invoice([line("20.00", "4.00")])]), [
      { taxRate: "5.50", amount: "10.00" },
      { taxRate: "20.00", amount: "6.00" },
    ]);
  });

  test("what was given back is to bill again, credited already or not yet", () => {
    const billed = [line("20.00", "10.00")];
    for (const since of [{ credited: [line("20.00", "4.00")] }, { toCredit: 400 }]) {
      assert.deepEqual(lateFeeRatesToInvoice(owed, [invoice(billed, since)]), [
        { taxRate: "5.50", amount: "10.00" },
        { taxRate: "20.00", amount: "4.00" },
      ]);
    }
  });

  test("returns at one rate are one, and outside tax is 0 %", () => {
    assert.deepEqual(
      lateFeeRatesToInvoice(
        [
          { taxRate: null, amount: "3.00" },
          { taxRate: "0.00", amount: "2.00" },
          { taxRate: "20.00", amount: "0.00" },
        ],
        [],
      ),
      [{ taxRate: "0.00", amount: "5.00" }],
    );
  });

  test("a payment beyond what is left is still billed at the fees' rates", () => {
    const billed = [invoice([line("20.00", "10.00"), line("5.50", "10.00")])];
    assert.equal(lateFeeRatesToInvoice(owed, billed).length, 2);
    assert.deepEqual(lateFeeRatesToInvoice([], billed), []);
  });
});

describe("a new total shared by rate", () => {
  const fees = [
    { taxRate: "20.00", computed: 1000 },
    { taxRate: "5.50", computed: 1000 },
  ];
  const share = (total: number, billed: Record<string, number> = {}, unit = 1) =>
    shareLateFeeByRate(total, fees, new Map(Object.entries(billed)), unit);

  test("follows what the rule gave, down to what is invoiced at each rate", () => {
    assert.deepEqual(share(1200), [600, 600]);
    // 10.00 invoiced at 20 % already: that rate keeps it, the reduction is the other's.
    assert.deepEqual(share(1200, { "20.00": 1000 }), [1000, 200]);
    assert.deepEqual(share(1000, { "20.00": 1000 }), [1000, 0]);
    assert.deepEqual(share(1500, { "20.00": 500, "5.50": 500 }), [750, 750]);
    // Above its share by a part only.
    assert.deepEqual(share(1001, { "5.50": 501 }), [500, 501]);
  });

  test("keeps several rates at once, and shares the rest of a rate over its fees", () => {
    const more = [...fees, { taxRate: "10.00", computed: 1000 }, { taxRate: "10.00", computed: 0 }];
    const billed = new Map([
      ["20.00", 1000],
      ["5.50", 700],
    ]);
    assert.deepEqual(shareLateFeeByRate(1800, more, billed, 1), [1000, 700, 100, 0]);
  });

  test("in whole yen, and adding up to the total", () => {
    assert.deepEqual(share(1100, {}, 100), [600, 500]);
    for (let total = 0; total <= 2000; total += 37) {
      const billed = { "20.00": Math.min(total, 400) };
      assert.equal(
        share(total, billed).reduce((sum, part) => sum + part, 0),
        total,
      );
    }
  });
});

test("fees that would leave less owed than an invoice bills, at its rate or in all", () => {
  const twenty = { taxRate: "20.00", amount: "10.00" };
  const reduced = { taxRate: "5.50", amount: "10.00" };
  const fees = [twenty, reduced];
  assert.equal(billedAboveOwed(fees, [reduced], new Map([["20.00", 400]])), true);
  assert.equal(billedAboveOwed(fees, [twenty], new Map([["20.00", 400]])), false);
  // Invoiced while the store charged no tax: at 0 %, a rate no fee has.
  assert.equal(billedAboveOwed(fees, [twenty], new Map([["0.00", 1000]])), false);
  assert.equal(billedAboveOwed(fees, [twenty], new Map([["0.00", 1001]])), true);
});

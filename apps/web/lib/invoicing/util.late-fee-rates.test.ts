import assert from "node:assert/strict";
import { describe, test } from "node:test";

import type { InvoiceLineSnapshot } from "@louez/types";

import { type InvoicedLateFee, lateFeeRatesToInvoice } from "./util.late-fee-rates";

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

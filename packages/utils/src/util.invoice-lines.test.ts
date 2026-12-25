import assert from "node:assert/strict";
import { test } from "node:test";

import { scaleInvoiceLines } from "./util.invoice-lines";

test("proportional scaling reconciles rounded line amounts to the paid total", () => {
  const scaled = scaleInvoiceLines(
    [
      {
        id: "standard",
        description: "Location sono",
        quantity: "1",
        unitPriceExclTax: "100.00",
        totalExclTax: "100.00",
        taxRate: "20.00",
        taxAmount: "20.00",
        totalInclTax: "120.00",
      },
      {
        id: "reduced",
        description: "Location accessoire",
        quantity: "1",
        unitPriceExclTax: "52.13",
        totalExclTax: "52.13",
        taxRate: "5.50",
        taxAmount: "2.87",
        totalInclTax: "55.00",
      },
    ],
    "58.33",
  );

  assert.deepEqual(
    scaled.map(({ totalExclTax, taxAmount, totalInclTax }) => ({
      totalExclTax,
      taxAmount,
      totalInclTax,
    })),
    [
      { totalExclTax: "33.33", taxAmount: "6.67", totalInclTax: "40.00" },
      { totalExclTax: "17.37", taxAmount: "0.96", totalInclTax: "18.33" },
    ],
  );
});

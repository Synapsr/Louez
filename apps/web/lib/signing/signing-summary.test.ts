import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { INDIVIDUAL_BILLING } from "@louez/utils";

import type { ContractContent } from "@/lib/pdf/contract-content";
import { getContractTotalsRows } from "@/lib/pdf/util.contract-totals";
import fr from "@/messages/fr.json";

import { signingSummaryOf } from "./signing-summary";

// What the customer reads before signing a contract: its lines, then what its
// total adds to them or takes off, so that the lines shown come to the total.

type Reservation = ContractContent["reservation"];

const DATE = new Date("2026-07-04T08:00:00Z");

/** A contract of two lines, 72.00 and 36.00, with the amounts given. */
const contractOf = (amounts: Partial<Reservation>): ContractContent => ({
  number: "C-2026-0001",
  reservation: {
    number: "R-1042",
    startDate: DATE,
    endDate: DATE,
    subtotalAmount: "108.00",
    depositAmount: "0.00",
    totalAmount: "108.00",
    deliveryFee: null,
    discountAmount: "0.00",
    subtotalExclTax: null,
    taxAmount: null,
    taxRate: null,
    taxDisplayMode: null,
    createdAt: DATE,
    outboundMethod: "store",
    returnMethod: "store",
    deliveryAddress: null,
    deliveryCity: null,
    deliveryPostalCode: null,
    returnAddress: null,
    returnCity: null,
    returnPostalCode: null,
    pickupLocationSnapshot: null,
    returnLocationSnapshot: null,
    ...amounts,
  },
  customer: {
    firstName: "Lena",
    lastName: "Vogel",
    email: "lena@example.invalid",
    phone: null,
    address: null,
    city: null,
    postalCode: null,
    ...INDIVIDUAL_BILLING,
  },
  customerFields: { customerType: "individual", definitions: [], values: {} },
  items: [
    ["item_1", "Kayak", "72.00"],
    ["item_2", "Paddle", "36.00"],
  ].map(([id, name, price]) => ({
    id,
    insured: false,
    productSnapshot: { name, description: null },
    quantity: 1,
    unitPrice: price,
    totalPrice: price,
    assignedUnitIdentifiers: [],
  })),
  itemDetails: [],
  payments: [],
  billedPeriod: null,
  store: {
    id: "store_1",
    name: "Kayak Rhône",
    slug: "kayak-rhone",
    logoUrl: null,
    darkLogoUrl: null,
    theme: null,
    address: null,
    phone: null,
    email: null,
    tvaNumber: null,
    primaryColor: "#0066FF",
    billingAddress: null,
  },
  currency: "EUR",
  timezone: "Europe/Paris",
  cgvHtml: null,
  isTest: false,
});

/** The contract's summary, once checked that its lines and charges come to its total. */
const summaryOf = (amounts: Partial<Reservation>) => {
  const summary = signingSummaryOf({ type: "contract", content: contractOf(amounts) });
  assert.ok(summary.kind === "contract");
  const shown = [
    ...summary.items.map((item) => item.totalPrice),
    ...summary.charges.map((charge) => charge.amount),
  ].reduce((sum, amount) => sum + amount, 0);
  assert.equal(shown.toFixed(2), summary.total.toFixed(2), "the lines shown come to the total");
  return summary;
};

describe("the summary of a contract to sign", () => {
  test("a free delivery is one of its lines, as on its PDF; a pickup has none", () => {
    const free = { deliveryFee: "0.00", totalAmount: "108.00" };
    assert.deepEqual(summaryOf({ ...free, outboundMethod: "address" }).charges, [
      { kind: "deliveryFee", amount: 0 },
    ]);
    assert.deepEqual(summaryOf(free).charges, []);
  });

  test("a delivery fee is one of the lines the total adds up from", () => {
    const summary = summaryOf({ deliveryFee: "12.00", totalAmount: "120.00" });
    assert.deepEqual(summary.charges, [{ kind: "deliveryFee", amount: 12 }]);
    assert.equal(summary.total, 120);
  });

  test("nothing beside the lines: no charge, and the deposit apart from the total", () => {
    const summary = summaryOf({ deliveryFee: "0.00", depositAmount: "300.00" });
    assert.deepEqual(summary.charges, []);
    assert.equal(summary.total, 108);
    assert.equal(summary.deposit, 300);
  });

  test("prices with tax: the lines hold it, no tax line adds it again", () => {
    const summary = summaryOf({
      discountAmount: "8.00",
      deliveryFee: "20.00",
      totalAmount: "120.00",
      subtotalExclTax: "100.00",
      taxAmount: "20.00",
      taxRate: "20.00",
      taxDisplayMode: "inclusive",
    });
    assert.deepEqual(summary.charges, [
      { kind: "discount", amount: -8 },
      { kind: "deliveryFee", amount: 20 },
    ]);
  });

  test("prices before tax: the tax comes last, with its rate", () => {
    const summary = summaryOf({
      discountAmount: "8.00",
      deliveryFee: "20.00",
      totalAmount: "144.00",
      subtotalExclTax: "120.00",
      taxAmount: "24.00",
      taxRate: "20.00",
      taxDisplayMode: "exclusive",
    });
    assert.deepEqual(summary.charges, [
      { kind: "discount", amount: -8 },
      { kind: "deliveryFee", amount: 20 },
      { kind: "tax", amount: 24 },
    ]);
    assert.equal(summary.taxRate, 20);
  });

  test("a discount the engine capped: the part applied", () => {
    const summary = summaryOf({ discountAmount: "110.00", totalAmount: "20.00" });
    assert.deepEqual(summary.charges, [{ kind: "discount", amount: -88 }]);
  });

  test("a total its lines and charges do not explain: the difference, as an adjustment", () => {
    assert.deepEqual(summaryOf({ deliveryFee: "12.00", totalAmount: "125.50" }).charges, [
      { kind: "deliveryFee", amount: 12 },
      { kind: "adjustment", amount: 5.5 },
    ]);
    assert.deepEqual(summaryOf({ discountAmount: "8.00", totalAmount: "95.00" }).charges, [
      { kind: "discount", amount: -8 },
      { kind: "adjustment", amount: -5 },
    ]);
  });

  test("the amounts are the ones the contract's PDF prints", () => {
    const amounts = {
      discountAmount: "8.00",
      deliveryFee: "20.00",
      totalAmount: "144.00",
      depositAmount: "300.00",
      subtotalExclTax: "120.00",
      taxAmount: "24.00",
      taxRate: "20.00",
      taxDisplayMode: "exclusive" as const,
    };
    const summary = summaryOf(amounts);
    const printed = new Map(
      getContractTotalsRows(contractOf(amounts).reservation, fr.contract.totals, "fr-FR").map(
        (row) => [row.kind, row.amount],
      ),
    );
    for (const charge of summary.charges) {
      assert.ok(charge.kind !== "adjustment");
      assert.equal(charge.amount, printed.get(charge.kind), charge.kind);
    }
    assert.equal(summary.total, printed.get("total"));
    assert.equal(summary.deposit, printed.get("deposit"));
  });
});

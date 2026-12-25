import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { describe, mock, test } from "node:test";

import type { PricingBreakdown } from "@louez/types";

// @louez/utils is a CommonJS workspace package: its named exports are not
// statically visible to the ESM loader, so hand them over through require.
const require = createRequire(import.meta.url);
const utils: Record<string, unknown> = require("@louez/utils");

mock.module("@louez/utils", { namedExports: utils });

const { compareReservationDemand, fingerprintReservationEdit } =
  await import("./util.reservation-edit");

const START = new Date("2031-06-10T09:00:00.000Z");
const END = new Date("2031-06-12T09:00:00.000Z");
const DAY = 86_400_000;

const reservation = {
  status: "confirmed",
  startDate: START,
  endDate: END,
  pickupDayUnbilled: false,
  pricingTimezone: "Europe/Paris",
  subtotalAmount: "20.00",
  depositAmount: "0.00",
  totalAmount: "30.00",
  deliveryFee: "15.00",
  deliveryFeeManual: false,
  discountAmount: "5.00",
  tulipInsuranceOptIn: null,
  tulipInsuranceAmount: null,
  outboundMethod: "address",
  pickupLocationId: null,
  deliveryOption: "delivery",
  deliveryAddress: "1 rue du Port",
  deliveryCity: "Brest",
  deliveryPostalCode: "29200",
  deliveryCountry: "FR",
  deliveryLatitude: "48.3900000",
  deliveryLongitude: "-4.4860000",
  returnMethod: "store",
  returnLocationId: "loc_a",
  returnAddress: null,
  returnCity: null,
  returnPostalCode: null,
  returnCountry: null,
  returnLatitude: null,
  returnLongitude: null,
};
const manualPrice: PricingBreakdown = {
  basePrice: 10,
  effectivePrice: 10,
  duration: 2,
  pricingMode: "day",
  pricingKind: "duration",
  discountPercent: null,
  discountAmount: 0,
  tierApplied: null,
  taxRate: null,
  taxAmount: null,
  subtotalExclTax: null,
  subtotalInclTax: null,
  isManualOverride: true,
};
const item: {
  id: string;
  productId: string | null;
  quantity: number;
  unitPrice: string;
  totalPrice: string;
  depositPerUnit: string;
  pricingBreakdown: PricingBreakdown | null;
} = {
  id: "itm_a",
  productId: "bike",
  quantity: 1,
  unitPrice: "10.00",
  totalPrice: "20.00",
  depositPerUnit: "0.00",
  pricingBreakdown: null,
};

describe("fingerprintReservationEdit", () => {
  const basis = fingerprintReservationEdit(reservation, [item]);

  test("two reads of the same reservation agree, whatever the money's digits or the lines' order", () => {
    const other = { ...item, id: "itm_b", productId: "helmet" };
    assert.equal(
      fingerprintReservationEdit({ ...reservation, totalAmount: "30", deliveryLatitude: "48.39" }, [
        { ...item, unitPrice: "10", totalPrice: "20", depositPerUnit: "0" },
      ]),
      basis,
    );
    assert.equal(
      fingerprintReservationEdit(reservation, [other, item]),
      fingerprintReservationEdit(reservation, [item, other]),
    );
  });

  test("every field an edit is computed from changes it", () => {
    const changes = [
      { status: "ongoing" },
      { startDate: new Date(START.getTime() + 1) },
      { endDate: new Date(END.getTime() + 1) },
      { subtotalAmount: "21.00" },
      { depositAmount: "1.00" },
      { totalAmount: "31.00" },
      { deliveryFee: "0.00" },
      { deliveryFeeManual: true },
      { discountAmount: "0.00" },
      { tulipInsuranceOptIn: true },
      { tulipInsuranceAmount: "4.00" },
      { outboundMethod: "store" },
      { pickupLocationId: "loc_b" },
      { deliveryOption: "pickup" },
      { deliveryAddress: "2 rue du Port" },
      { deliveryCity: "Quimper" },
      { deliveryPostalCode: "29000" },
      { deliveryCountry: "BE" },
      { deliveryLatitude: "48.4" },
      { deliveryLongitude: "-4.5" },
      { returnMethod: "address" },
      { returnLocationId: "loc_b" },
      { returnAddress: "1 rue du Port" },
      { returnCity: "Brest" },
      { returnPostalCode: "29200" },
      { returnCountry: "FR" },
      { returnLatitude: "48.39" },
      { returnLongitude: "-4.486" },
      { pickupDayUnbilled: true },
      { pricingTimezone: "Indian/Reunion" },
    ];
    for (const change of changes) {
      assert.notEqual(
        fingerprintReservationEdit({ ...reservation, ...change }, [item]),
        basis,
        JSON.stringify(change),
      );
    }

    const itemChanges = [
      { id: "itm_z" },
      { productId: "helmet" },
      { quantity: 2 },
      { unitPrice: "11.00" },
      { totalPrice: "22.00" },
      { depositPerUnit: "5.00" },
      { pricingBreakdown: manualPrice },
    ];
    for (const change of itemChanges) {
      assert.notEqual(
        fingerprintReservationEdit(reservation, [{ ...item, ...change }]),
        basis,
        JSON.stringify(change),
      );
    }
    assert.notEqual(fingerprintReservationEdit(reservation, []), basis);
    assert.notEqual(
      fingerprintReservationEdit(reservation, [item, { ...item, id: "itm_b" }]),
      basis,
    );
  });
});

describe("compareReservationDemand", () => {
  const SIZE = [{ key: "size", label: "Size", position: 0 }];
  // Only the wetsuit sells by size.
  const axesOf = (productId: string) => (productId === "wetsuit" ? SIZE : []);
  const helmets = { productId: "helmet", quantity: 1 };
  const lines = [{ productId: "bike", quantity: 2 }, helmets, { productId: null, quantity: 1 }];
  const previous = { start: START, end: END, lines };
  const raised = (next: typeof previous) => [
    ...compareReservationDemand(previous, next, axesOf).raisedProductIds,
  ];

  test("the same window and quantities change nothing", () => {
    const demand = compareReservationDemand(
      previous,
      { ...previous, lines: [...lines].reverse() },
      axesOf,
    );
    assert.equal(demand.changed, false);
    assert.equal(demand.raisedProductIds.size, 0);
  });

  test("a higher quantity or a new line raises that product only", () => {
    assert.deepEqual(
      raised({ ...previous, lines: [{ productId: "bike", quantity: 3 }, helmets] }),
      ["bike"],
    );
    assert.deepEqual(
      raised({ ...previous, lines: [...lines, { productId: "lock", quantity: 1 }] }),
      ["lock"],
    );
  });

  test("quantity moved between two lines of a product raises nothing", () => {
    const demand = compareReservationDemand(
      previous,
      {
        ...previous,
        lines: [{ productId: "bike", quantity: 1 }, { productId: "bike", quantity: 1 }, helmets],
      },
      axesOf,
    );
    assert.deepEqual(demand, { changed: false, raisedProductIds: new Set() });
  });

  test("quantity moved from one size to another asks more of that product", () => {
    const sized = (size: string, quantity: number) => ({
      productId: "wetsuit",
      quantity,
      combinationKey: `size:${size}`,
      selectedAttributes: { size },
    });
    const demand = compareReservationDemand(
      { start: START, end: END, lines: [sized("S", 2), sized("L", 1), helmets] },
      { start: START, end: END, lines: [sized("S", 1), sized("L", 2), helmets] },
      axesOf,
    );
    assert.equal(demand.changed, true);
    assert.deepEqual([...demand.raisedProductIds], ["wetsuit"]);
  });

  test("a size lowered with nothing raised asks for no more", () => {
    const sized = (size: string, quantity: number) => ({
      productId: "wetsuit",
      quantity,
      combinationKey: `size:${size}`,
      selectedAttributes: { size },
    });
    const demand = compareReservationDemand(
      { start: START, end: END, lines: [sized("S", 2), sized("L", 1)] },
      { start: START, end: END, lines: [sized("S", 1), sized("L", 1)] },
      axesOf,
    );
    assert.equal(demand.changed, true);
    assert.equal(demand.raisedProductIds.size, 0);
  });

  test("a value kept from a dropped axis is no choice: such lines are one pool", () => {
    // The colour axis is gone: both lines are served by any S, as the stock check reads them.
    const line = (color: string, quantity: number) => ({
      productId: "wetsuit",
      quantity,
      combinationKey: null,
      selectedAttributes: { size: "S", color },
    });
    const demand = compareReservationDemand(
      { start: START, end: END, lines: [line("red", 2), line("blue", 1)] },
      { start: START, end: END, lines: [line("red", 1), line("blue", 2)] },
      axesOf,
    );
    assert.deepEqual(demand, { changed: false, raisedProductIds: new Set() });
  });

  test("a line of the pooled key and a line of no key are the same pool", () => {
    const line = (combinationKey: string | null, quantity: number) => ({
      productId: "wetsuit",
      quantity,
      combinationKey,
      selectedAttributes: null,
    });
    const demand = compareReservationDemand(
      { start: START, end: END, lines: [line("__default", 2), line(null, 1)] },
      { start: START, end: END, lines: [line("__default", 1), line(null, 2)] },
      axesOf,
    );
    assert.deepEqual(demand, { changed: false, raisedProductIds: new Set() });
  });

  test("a lower quantity or a removed line changes the demand without raising it", () => {
    const demand = compareReservationDemand(
      previous,
      {
        ...previous,
        lines: [{ productId: "bike", quantity: 1 }],
      },
      axesOf,
    );
    assert.equal(demand.changed, true);
    assert.equal(demand.raisedProductIds.size, 0);
  });

  test("a window that reaches outside the previous one raises every product", () => {
    for (const next of [
      { ...previous, end: new Date(END.getTime() + DAY) },
      { ...previous, start: new Date(START.getTime() - DAY) },
      { ...previous, start: new Date(START.getTime() + DAY), end: new Date(END.getTime() + DAY) },
    ]) {
      assert.deepEqual(raised(next), ["bike", "helmet"]);
      assert.equal(compareReservationDemand(previous, next, axesOf).changed, true);
    }
  });

  test("a shorter window inside the previous one raises nothing", () => {
    const demand = compareReservationDemand(
      previous,
      {
        ...previous,
        start: new Date(START.getTime() + DAY / 2),
        end: new Date(END.getTime() - DAY / 2),
      },
      axesOf,
    );
    assert.equal(demand.changed, true);
    assert.equal(demand.raisedProductIds.size, 0);
  });
});

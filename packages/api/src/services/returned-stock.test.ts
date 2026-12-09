import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mock, test } from "node:test";

// tsx loads these packages as CommonJS, whose `export *` names ESM cannot see.
const require = createRequire(import.meta.url);
for (const name of ["@louez/types", "@louez/utils"]) {
  const namedExports: Record<string, unknown> = require(name);
  mock.module(name, { namedExports });
}
mock.module("@louez/db", {
  namedExports: {
    buildReservationAvailabilityPredicate: () => undefined,
    buildReservationOverlapPredicate: () => undefined,
    buildUnitRentableDuringPredicate: () => undefined,
    getBlockingReservationStatuses: () => ["pending", "confirmed", "ongoing"],
    loadConsumableReservedQuantities: async () => new Map(),
    getReservationAvailabilityEnd: (reservation: { endDate: Date }) => reservation.endDate,
    db: {},
    productUnitDowntimes: {},
    productUnits: {},
    productAccessories: {},
    products: {},
    reservations: {},
    reservationItemReturns: {},
    stores: {},
  },
});

const { netOfExcludedUnits } = await import("./availability");
const { outstandingOf, splitByReturns } = await import("./returned-stock");
const { calculatePeakReservedQuantities } = await import("@louez/utils");

const START = new Date("2030-06-01T08:00:00Z");
const END = new Date("2030-06-03T18:00:00Z");
const at = (iso: string) => new Date(iso);
const returned = (quantity: number, iso: string, unitIds: string[] = []) => ({
  quantity,
  returnedAt: at(iso),
  units: unitIds.map((productUnitId) => ({ productUnitId })),
});

test("a line still has out its quantity and units less what its returns gave back", () => {
  const outstanding = outstandingOf({
    quantity: 5,
    assignedUnits: [{ productUnitId: "u1" }, { productUnitId: "u2" }, { productUnitId: "u3" }],
    returns: [returned(3, "2030-06-02T10:00:00Z", ["u1"]), returned(1, "2030-06-02T12:00:00Z")],
  });
  assert.equal(outstanding.quantity, 1);
  assert.deepEqual(
    outstanding.assignedUnits.map((unit) => unit.productUnitId),
    ["u2", "u3"],
  );
});

test("what came back is asked until its return plus the buffer, the rest until the end", () => {
  const reservation = {
    status: "ongoing",
    startDate: START,
    endDate: END,
    items: [
      {
        productId: "chairs",
        quantity: 5,
        assignedUnits: [],
        returns: [returned(3, "2030-06-02T10:00:00Z"), returned(2, "2030-06-02T14:00:00Z")],
      },
    ],
  };
  const net = netOfExcludedUnits({
    reservations: [reservation],
    excludedProductUnitIds: new Set(),
    excludedUnitInfo: new Map(),
  });
  const reservedOver = (start: string, end: string) =>
    calculatePeakReservedQuantities({
      reservations: net,
      startDate: at(start),
      endDate: at(end),
      turnoverBufferMinutes: 60,
    }).reservedByProduct.get("chairs") ?? 0;
  assert.equal(reservedOver("2030-06-02T10:30:00Z", "2030-06-02T10:45:00Z"), 5);
  assert.equal(reservedOver("2030-06-02T11:00:00Z", "2030-06-02T12:00:00Z"), 2);
  assert.equal(reservedOver("2030-06-02T15:00:00Z", "2030-06-03T12:00:00Z"), 0);

  // The advisory readers split the same way.
  const split = splitByReturns(reservation);
  assert.deepEqual(
    split.map((entry) => [entry.endDate.toISOString(), entry.items.map((item) => item.quantity)]),
    [
      [END.toISOString(), [0]],
      ["2030-06-02T10:00:00.000Z", [3]],
      ["2030-06-02T14:00:00.000Z", [2]],
    ],
  );
});

test("a late return holds what it gave back until it came back, then for the buffer", () => {
  // Due back at 10:00, back at 11:00, with a 30-minute buffer: busy until 11:30.
  const end = at("2030-06-03T10:00:00Z");
  const reservation = {
    status: "ongoing",
    startDate: START,
    endDate: end,
    items: [
      {
        productId: "chairs",
        quantity: 2,
        assignedUnits: [],
        returns: [returned(2, "2030-06-03T11:00:00Z")],
      },
    ],
  };
  const [, late] = splitByReturns(reservation);
  assert.equal(late?.endDate.toISOString(), "2030-06-03T11:00:00.000Z");
  const net = netOfExcludedUnits({
    reservations: [reservation],
    excludedProductUnitIds: new Set(),
    excludedUnitInfo: new Map(),
  });
  const reservedOver = (start: string, finish: string) =>
    calculatePeakReservedQuantities({
      reservations: net,
      startDate: at(start),
      endDate: at(finish),
      turnoverBufferMinutes: 30,
    }).reservedByProduct.get("chairs") ?? 0;
  assert.equal(reservedOver("2030-06-03T11:15:00Z", "2030-06-03T12:00:00Z"), 2);
  assert.equal(reservedOver("2030-06-03T11:30:00Z", "2030-06-03T12:00:00Z"), 0);
});

test("a returned unit counts on its own combination until its return, and no longer on the line", () => {
  const net = netOfExcludedUnits({
    reservations: [
      {
        status: "ongoing",
        startDate: START,
        endDate: END,
        items: [
          {
            productId: "bikes",
            combinationKey: null,
            quantity: 2,
            assignedUnits: [{ productUnitId: "m1" }, { productUnitId: "l1" }],
            returns: [returned(1, "2030-06-02T10:00:00Z", ["m1"])],
          },
        ],
      },
    ],
    excludedProductUnitIds: new Set(),
    excludedUnitInfo: new Map(),
    combinationKeyByUnitId: new Map([
      ["m1", "size:M"],
      ["l1", "size:L"],
    ]),
  });
  assert.deepEqual(
    net.map((segment) => [
      segment.endDate.toISOString(),
      segment.items.map((item) => [item.combinationKey, item.heldUnit, item.quantity]),
    ]),
    [
      [END.toISOString(), [["size:L", true, 1]]],
      ["2030-06-02T10:00:00.000Z", [["size:M", true, 1]]],
    ],
  );
});

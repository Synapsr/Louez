import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { describe, mock, test } from "node:test";

import type {
  PreparationAccessoryLink,
  PreparationFieldDefinition,
} from "./util.preparation-sheet";

// @louez/utils is a CommonJS workspace package: its named exports are not
// statically visible to the ESM loader, so hand them over through require.
const require = createRequire(import.meta.url);
const utils: Record<string, unknown> = require("@louez/utils");
mock.module("@louez/utils", { namedExports: utils });

const { resolveReservationLegs } = await import("@louez/utils");
const {
  bookedByProduct,
  handoverLeg,
  lineAccessories,
  lineUnits,
  missingAccessories,
  recordedFieldValues,
  unitDetails,
  unitFieldValues,
} = await import("./util.preparation-sheet");

const field = (
  id: string,
  overrides: Partial<PreparationFieldDefinition> = {},
): PreparationFieldDefinition => ({
  id,
  label: `Field ${id}`,
  type: "text",
  format: null,
  unit: null,
  collectMode: "optional",
  ...overrides,
});

const height = field("height", { type: "number", unit: "cm", collectMode: "required" });
const level = field("level", { type: "select" });
const helmet = field("helmet", { type: "checkbox" });

describe("a rented unit's fields", () => {
  test("lists the values in the fields' order and a required one still empty", () => {
    assert.deepEqual(unitFieldValues([height, level, helmet], { helmet: "true", level: " Pro " }), [
      {
        id: "height",
        label: "Field height",
        type: "number",
        format: null,
        unit: "cm",
        value: null,
      },
      { id: "level", label: "Field level", type: "select", format: null, unit: null, value: "Pro" },
      {
        id: "helmet",
        label: "Field helmet",
        type: "checkbox",
        format: null,
        unit: null,
        value: "true",
      },
    ]);
  });

  test("leaves out an optional field left empty", () => {
    assert.deepEqual(unitFieldValues([level], { level: "  " }), []);
    assert.deepEqual(recordedFieldValues([height, level], { level: "Pro" }), [
      { id: "level", label: "Field level", type: "select", format: null, unit: null, value: "Pro" },
    ]);
  });

  test("keeps a unit with a name or a value, flags one a required field still lacks", () => {
    const units = unitDetails(
      [height, level],
      [
        { unitIndex: 0, participantName: "Léa", values: { height: "172" } },
        { unitIndex: 1, participantName: null, values: {} },
        { unitIndex: 2, participantName: null, values: { level: "Pro" } },
      ],
    );
    assert.deepEqual(
      units.map((unit) => [unit.unitIndex, unit.participantName, unit.incomplete]),
      [
        [0, "Léa", false],
        [1, null, true],
        [2, null, true],
      ],
    );
    assert.deepEqual(
      unitDetails([level], [{ unitIndex: 0, participantName: null, values: {} }]),
      [],
    );
  });
});

describe("the handover", () => {
  const delivery = {
    deliveryAddress: "2 River Road",
    deliveryCity: "Brest",
    deliveryPostalCode: "29200",
    deliveryCountry: "FR",
  };
  const deliveryAddress = {
    address: "2 River Road",
    city: "Brest",
    postalCode: "29200",
    country: "FR",
  };
  const location = {
    type: "additional" as const,
    name: "Harbour kiosk",
    address: "1 Quay",
    city: "Brest",
    postalCode: "29200",
    country: "FR",
    latitude: 48.38,
    longitude: -4.49,
  };
  const kiosk = {
    name: "Harbour kiosk",
    address: "1 Quay",
    city: "Brest",
    postalCode: "29200",
    country: "FR",
  };
  const legsOf = (reservation: Parameters<typeof resolveReservationLegs>[0], customers = true) => {
    const legs = resolveReservationLegs(reservation);
    return [handoverLeg(legs.pickup, customers), handoverLeg(legs.dropoff, customers)];
  };

  test("at the store names the location chosen, never an address", () => {
    assert.deepEqual(
      legsOf({
        outboundMethod: "store",
        returnMethod: "store",
        pickupLocationSnapshot: location,
        ...delivery,
      }),
      [
        { method: "store", location: kiosk, address: null },
        { method: "store", location: kiosk, address: null },
      ],
    );
    assert.deepEqual(legsOf({ outboundMethod: "store", returnMethod: "store" }), [
      { method: "store", location: null, address: null },
      { method: "store", location: null, address: null },
    ]);
  });

  test("a legacy delivery row goes out to the customer's address", () => {
    const [outbound, back] = legsOf({
      outboundMethod: "store",
      returnMethod: "store",
      deliveryOption: "delivery",
      pickupLocationSnapshot: location,
      ...delivery,
    });
    assert.deepEqual(outbound, { method: "address", location: null, address: deliveryAddress });
    assert.deepEqual(back, { method: "store", location: kiosk, address: null });
  });

  test("a collection without its own address goes to the delivery one", () => {
    const [, back] = legsOf({ outboundMethod: "address", returnMethod: "address", ...delivery });
    assert.deepEqual(back, { method: "address", location: null, address: deliveryAddress });
  });

  test("an address is given only to a reader of customers, and never an empty one", () => {
    assert.deepEqual(
      legsOf(
        {
          outboundMethod: "address",
          returnMethod: "address",
          deliveryOption: "delivery",
          ...delivery,
        },
        false,
      ),
      [
        { method: "address", location: null, address: null },
        { method: "address", location: null, address: null },
      ],
    );
    assert.deepEqual(legsOf({ outboundMethod: "address", returnMethod: "store" })[0], {
      method: "address",
      location: null,
      address: null,
    });
  });
});

describe("a line's units", () => {
  const unit = { id: "riu_1", productUnitId: "unit_1", identifier: "SN-001" };
  const deletedUnit = { id: "riu_2", productUnitId: null, identifier: "SN-002" };

  test("counts those still to assign on a tracked product", () => {
    assert.deepEqual(lineUnits(true, 3, [unit]), { assigned: [unit], deleted: [], missing: 2 });
    assert.equal(lineUnits(true, 1, [unit, { ...unit, id: "riu_3" }])?.missing, 0);
    assert.deepEqual(lineUnits(true, 2, []), { assigned: [], deleted: [], missing: 2 });
  });

  test("never counts a unit deleted from the stock since as assigned", () => {
    assert.deepEqual(lineUnits(true, 2, [unit, deletedUnit]), {
      assigned: [unit],
      deleted: [{ id: "riu_2", identifier: "SN-002" }],
      missing: 1,
    });
  });

  test("has none on a product counted by quantity, unless some were assigned", () => {
    assert.equal(lineUnits(false, 2, []), null);
    assert.deepEqual(lineUnits(false, 2, [unit]), { assigned: [unit], deleted: [], missing: 0 });
  });
});

describe("accessories", () => {
  const links: PreparationAccessoryLink[] = [
    {
      productId: "bike",
      productName: "Bike",
      accessoryId: "helmet",
      accessoryName: "Helmet",
      required: true,
      quantity: 1,
    },
    {
      productId: "bike",
      productName: "Bike",
      accessoryId: "lock",
      accessoryName: "Lock",
      required: false,
      quantity: 0,
    },
    {
      productId: "bike",
      productName: "Bike",
      accessoryId: "basket",
      accessoryName: "Basket",
      required: false,
      quantity: 1,
    },
    {
      productId: "kayak",
      productName: "Kayak",
      accessoryId: "paddle",
      accessoryName: "Paddle",
      required: true,
      quantity: 2,
    },
  ];
  const lines = [
    { productId: "bike", quantity: 2 },
    { productId: "helmet", quantity: 1 },
    { productId: "lock", quantity: 1 },
    { productId: "bike", quantity: 1 },
  ];
  const booked = bookedByProduct(lines);

  test("adds up what every line books of a product", () => {
    assert.equal(booked.get("bike"), 3);
    assert.equal(booked.get("basket"), undefined);
  });

  test("lists every required accessory and an optional one booked, by the product's order", () => {
    assert.deepEqual(lineAccessories("bike", links, booked), [
      { productId: "helmet", name: "Helmet", required: true, quantityPerUnit: 1, booked: 1 },
      { productId: "lock", name: "Lock", required: false, quantityPerUnit: 1, booked: 1 },
    ]);
    assert.deepEqual(lineAccessories("helmet", links, booked), []);
  });

  test("names a required accessory booked too few times, as the checkout counts it", () => {
    assert.deepEqual(missingAccessories(lines, links), [
      {
        accessoryId: "helmet",
        accessoryName: "Helmet",
        products: [{ productId: "bike", productName: "Bike" }],
        required: 3,
        booked: 1,
      },
    ]);
    assert.deepEqual(
      missingAccessories(
        [
          { productId: "kayak", quantity: 1 },
          { productId: "paddle", quantity: 2 },
        ],
        links,
      ),
      [],
    );
  });

  test("an accessory several products require is short once, naming each of them", () => {
    const shared: PreparationAccessoryLink[] = [
      ...links,
      {
        productId: "kayak",
        productName: "Kayak",
        accessoryId: "helmet",
        accessoryName: "Helmet",
        required: true,
        quantity: 1,
      },
    ];
    // 2 helmets for the kayaks and 1 for the bike, 2 booked: one entry, both products.
    assert.deepEqual(
      missingAccessories(
        [
          { productId: "kayak", quantity: 2 },
          { productId: "paddle", quantity: 4 },
          { productId: "bike", quantity: 1 },
          { productId: "helmet", quantity: 2 },
        ],
        shared,
      ),
      [
        {
          accessoryId: "helmet",
          accessoryName: "Helmet",
          products: [
            { productId: "kayak", productName: "Kayak" },
            { productId: "bike", productName: "Bike" },
          ],
          required: 3,
          booked: 2,
        },
      ],
    );
  });
});

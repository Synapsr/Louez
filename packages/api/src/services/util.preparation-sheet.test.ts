import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  bookedByProduct,
  handoverLeg,
  lineAccessories,
  lineUnits,
  missingAccessories,
  recordedFieldValues,
  unitDetails,
  unitFieldValues,
  type PreparationAccessoryLink,
  type PreparationFieldDefinition,
} from "./util.preparation-sheet";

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
  const address = { address: "2 River Road", city: "Brest", postalCode: "29200", country: "FR" };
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

  test("at the store names the location chosen, never an address", () => {
    assert.deepEqual(handoverLeg("store", location, address, true), {
      method: "store",
      location: {
        name: "Harbour kiosk",
        address: "1 Quay",
        city: "Brest",
        postalCode: "29200",
        country: "FR",
      },
      address: null,
    });
    assert.deepEqual(handoverLeg("store", null, address, true).location, null);
  });

  test("at an address gives it only to a reader of customers", () => {
    assert.deepEqual(handoverLeg("address", location, address, true), {
      method: "address",
      location: null,
      address,
    });
    assert.deepEqual(handoverLeg("address", null, address, false), {
      method: "address",
      location: null,
      address: null,
    });
  });
});

describe("a line's units", () => {
  const unit = { id: "riu_1", productUnitId: "unit_1", identifier: "SN-001" };

  test("counts those still to assign on a tracked product", () => {
    assert.deepEqual(lineUnits(true, 3, [unit]), { assigned: [unit], missing: 2 });
    assert.equal(lineUnits(true, 1, [unit, { ...unit, id: "riu_2" }])?.missing, 0);
    assert.deepEqual(lineUnits(true, 2, []), { assigned: [], missing: 2 });
  });

  test("has none on a product counted by quantity, unless some were assigned", () => {
    assert.equal(lineUnits(false, 2, []), null);
    assert.deepEqual(lineUnits(false, 2, [unit]), { assigned: [unit], missing: 0 });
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
        productId: "bike",
        productName: "Bike",
        accessoryId: "helmet",
        accessoryName: "Helmet",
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
});

import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { getReservationEmailPlaces } from "./util.reservation-email-places";

const store = { name: "Loueur", address: "1 quai du Port, 29200 Brest" };
const location = (name: string, address: string) => ({
  type: "additional" as const,
  name,
  address,
  city: "Brest",
  postalCode: "29200",
  country: "FR",
});
const delivered = {
  outboundMethod: "address",
  deliveryAddress: "5 rue des Goélands",
  deliveryCity: "Quimper",
  deliveryPostalCode: "29000",
};

describe("getReservationEmailPlaces", () => {
  test("store pickup with no location keeps the store's name and address as the pickup address", () => {
    assert.deepEqual(
      getReservationEmailPlaces({ outboundMethod: "store", returnMethod: "store" }, store),
      [{ kind: "pickup", name: "Loueur", address: store.address }],
    );
  });

  test("a store without an address and no location names no place", () => {
    assert.deepEqual(getReservationEmailPlaces({}, { name: "Loueur", address: null }), []);
  });

  test("one location for both legs: one row, its name above its address", () => {
    const port = location("Boutique du Port", "1 quai du Port");
    assert.deepEqual(
      getReservationEmailPlaces(
        { pickupLocationSnapshot: port, returnLocationSnapshot: port },
        store,
      ),
      [
        {
          kind: "pickupAndReturn",
          name: "Boutique du Port",
          address: "1 quai du Port, 29200 Brest",
        },
      ],
    );
  });

  test("two locations: the pickup one, then the return one", () => {
    assert.deepEqual(
      getReservationEmailPlaces(
        {
          pickupLocationSnapshot: location("Boutique du Port", "1 quai du Port"),
          returnLocationSnapshot: location("Annexe Gare", "3 place de la Gare"),
        },
        store,
      ),
      [
        { kind: "pickup", name: "Boutique du Port", address: "1 quai du Port, 29200 Brest" },
        { kind: "return", name: "Annexe Gare", address: "3 place de la Gare, 29200 Brest" },
      ],
    );
  });

  test("delivered, then brought back to the store: the delivery address has no store name", () => {
    assert.deepEqual(getReservationEmailPlaces({ ...delivered, returnMethod: "store" }, store), [
      { kind: "delivery", name: null, address: "5 rue des Goélands, 29000 Quimper" },
      { kind: "return", name: "Loueur", address: store.address },
    ]);
  });

  test("delivered and collected at the same address: one row", () => {
    assert.deepEqual(getReservationEmailPlaces({ ...delivered, returnMethod: "address" }, store), [
      { kind: "deliveryAndCollection", name: null, address: "5 rue des Goélands, 29000 Quimper" },
    ]);
  });

  test("collected at another address: the delivery address, then the collection one", () => {
    assert.deepEqual(
      getReservationEmailPlaces(
        {
          ...delivered,
          returnMethod: "address",
          returnAddress: "2 allée des Pins",
          returnCity: "Bénodet",
          returnPostalCode: "29950",
        },
        store,
      ),
      [
        { kind: "delivery", name: null, address: "5 rue des Goélands, 29000 Quimper" },
        { kind: "collection", name: null, address: "2 allée des Pins, 29950 Bénodet" },
      ],
    );
  });

  test("collected at the customer's after a pickup at the store", () => {
    assert.deepEqual(
      getReservationEmailPlaces(
        {
          outboundMethod: "store",
          returnMethod: "address",
          returnAddress: "2 allée des Pins",
          returnCity: "Bénodet",
          returnPostalCode: "29950",
        },
        store,
      ),
      [
        { kind: "pickup", name: "Loueur", address: store.address },
        { kind: "collection", name: null, address: "2 allée des Pins, 29950 Bénodet" },
      ],
    );
  });

  test("a reservation older than the legs, delivered, reads as delivered", () => {
    assert.deepEqual(
      getReservationEmailPlaces(
        {
          deliveryOption: "delivery",
          deliveryAddress: "5 rue des Goélands",
          deliveryCity: "Quimper",
          deliveryPostalCode: "29000",
        },
        store,
      )[0],
      { kind: "delivery", name: null, address: "5 rue des Goélands, 29000 Quimper" },
    );
  });

  test("a location recorded without an address keeps its name", () => {
    const desk = { ...location("Harbour desk", ""), city: "", postalCode: "" };
    assert.deepEqual(
      getReservationEmailPlaces(
        { pickupLocationSnapshot: desk, returnLocationSnapshot: desk },
        store,
      ),
      [{ kind: "pickupAndReturn", name: "Harbour desk", address: null }],
    );
    assert.deepEqual(
      getReservationEmailPlaces(
        {
          pickupLocationSnapshot: desk,
          returnLocationSnapshot: location("Annexe Gare", "3 place de la Gare"),
        },
        store,
      ),
      [
        { kind: "pickup", name: "Harbour desk", address: null },
        { kind: "return", name: "Annexe Gare", address: "3 place de la Gare, 29200 Brest" },
      ],
    );
  });

  test("a message that never recorded its places names none, not the store's", () => {
    assert.deepEqual(getReservationEmailPlaces({ placesRecorded: false }, store), []);
    assert.deepEqual(
      getReservationEmailPlaces({ placesRecorded: true, outboundMethod: null }, store),
      [{ kind: "pickup", name: "Loueur", address: store.address }],
    );
  });
});

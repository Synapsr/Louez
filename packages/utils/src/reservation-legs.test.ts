import assert from "node:assert/strict";
import { test } from "node:test";

import { resolveReservationLegs } from "./reservation-legs";

const location = (name: string) => ({
  type: "additional" as const,
  name,
  address: "1 Quay",
  city: "Brest",
  postalCode: "29200",
  country: "FR",
});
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

test("both legs at the store read their own location, the return falling back to the pickup one", () => {
  const kiosk = location("Kiosk");
  assert.deepEqual(
    resolveReservationLegs({
      outboundMethod: "store",
      returnMethod: "store",
      pickupLocationSnapshot: kiosk,
      returnLocationSnapshot: location("Station"),
    }),
    {
      pickup: { kind: "store", location: kiosk },
      dropoff: { kind: "store", location: location("Station") },
    },
  );
  assert.deepEqual(
    resolveReservationLegs({
      outboundMethod: "store",
      returnMethod: "store",
      pickupLocationSnapshot: kiosk,
    }).dropoff,
    { kind: "store", location: kiosk },
  );
  assert.deepEqual(resolveReservationLegs({}), {
    pickup: { kind: "store", location: null },
    dropoff: { kind: "store", location: null },
  });
});

test("a legacy delivery row goes out to the delivery address, only when it has one", () => {
  assert.deepEqual(
    resolveReservationLegs({ outboundMethod: "store", deliveryOption: "delivery", ...delivery })
      .pickup,
    { kind: "address", address: deliveryAddress },
  );
  assert.deepEqual(
    resolveReservationLegs({ outboundMethod: "store", deliveryOption: "delivery" }).pickup,
    { kind: "store", location: null },
  );
});

test("a collection reads its own address, else the delivery one", () => {
  assert.deepEqual(
    resolveReservationLegs({
      outboundMethod: "address",
      returnMethod: "address",
      ...delivery,
      returnAddress: "5 Hill Street",
      returnCity: "Quimper",
      returnPostalCode: "29000",
      returnCountry: "FR",
    }).dropoff,
    {
      kind: "address",
      address: { address: "5 Hill Street", city: "Quimper", postalCode: "29000", country: "FR" },
    },
  );
  assert.deepEqual(
    resolveReservationLegs({ outboundMethod: "address", returnMethod: "address", ...delivery })
      .dropoff,
    { kind: "address", address: deliveryAddress },
  );
});

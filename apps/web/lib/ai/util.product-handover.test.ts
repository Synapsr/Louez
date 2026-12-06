import assert from "node:assert/strict";
import { test } from "node:test";

import type { DeliverySettings, ProductDeliveryMode } from "@louez/types";
import { getDeliveryAvailability } from "@louez/utils";

import { productHandoverOf } from "./util.product-handover";

// The handover the AI assistants read for a product: the phone's catalog
// marks and the advisor's list_products give the same words.

const BREST = { latitude: "48.3904000", longitude: "-4.4861000" };
const NOWHERE = { latitude: null, longitude: null };
const delivery = (mode: DeliverySettings["mode"]): DeliverySettings => ({
  enabled: true,
  mode,
  pricePerKm: 1,
  minimumFee: 5,
  maximumDistance: null,
  freeDeliveryThreshold: null,
});
const handoversIn = (
  settings: DeliverySettings | undefined,
  place: { latitude: string | null; longitude: string | null },
) => {
  const availability = getDeliveryAvailability(settings, place);
  const modes: ProductDeliveryMode[] = ["inherit", "pickup_only", "delivery_only", "optional"];
  return Object.fromEntries(modes.map((mode) => [mode, productHandoverOf(mode, availability)]));
};

test("a store that delivers on demand: only the products that set their own", () => {
  assert.deepEqual(handoversIn(delivery("optional"), BREST), {
    inherit: null,
    pickup_only: "pickup only",
    delivery_only: "delivery required",
    optional: null,
  });
});

test("a store that delivers every booking: a product left to the customer is picked up or delivered", () => {
  for (const mode of ["required", "included"] as const) {
    assert.deepEqual(handoversIn(delivery(mode), BREST), {
      inherit: null,
      pickup_only: "pickup only",
      delivery_only: "delivery required",
      optional: "pickup or delivery",
    });
  }
});

test("a store that delivers every booking but cannot: its own products are unavailable, one left to the customer is picked up only", () => {
  for (const mode of ["required", "included"] as const) {
    assert.deepEqual(handoversIn(delivery(mode), NOWHERE), {
      inherit: "delivery unavailable",
      pickup_only: "pickup only",
      delivery_only: "delivery unavailable",
      optional: "pickup only",
    });
  }
});

test("a store that does not deliver: a product delivered only is unavailable, nothing on the others", () => {
  const offDelivery = { ...delivery("optional"), enabled: false };
  for (const settings of [undefined, offDelivery]) {
    assert.deepEqual(handoversIn(settings, BREST), {
      inherit: null,
      pickup_only: "pickup only",
      delivery_only: "delivery unavailable",
      optional: null,
    });
  }
});

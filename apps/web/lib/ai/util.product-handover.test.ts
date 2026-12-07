import assert from "node:assert/strict";
import { test } from "node:test";

import type { DeliverySettings, ProductDeliveryMode } from "@louez/types";
import { getDeliveryAvailability } from "@louez/utils";

import { productDeliveryFacts, productHandoverOf } from "./util.product-handover";

// The handover the AI assistants read for a product: the phone's catalog
// marks and the advisor's list_products give the same words.

const BREST = { latitude: "48.3904000", longitude: "-4.4861000" };
const NOWHERE = { latitude: null, longitude: null };
/** A store that delivers and lets its products set their own mode. */
const delivery = (mode: DeliverySettings["mode"]): DeliverySettings => ({
  enabled: true,
  perProductDeliveryModeEnabled: true,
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

test("a store that delivers without coordinates: a product delivered only is unavailable", () => {
  assert.deepEqual(handoversIn(delivery("optional"), NOWHERE), {
    inherit: null,
    pickup_only: "pickup only",
    delivery_only: "delivery unavailable",
    optional: null,
  });
});

test("a store that does not let its products set their own mode, or does not deliver: no product is marked", () => {
  const followsStore = { inherit: null, pickup_only: null, delivery_only: null, optional: null };
  for (const mode of ["optional", "required", "included"] as const) {
    for (const perProductDeliveryModeEnabled of [false, undefined]) {
      assert.deepEqual(
        handoversIn({ ...delivery(mode), perProductDeliveryModeEnabled }, BREST),
        followsStore,
      );
    }
  }
  for (const settings of [undefined, { ...delivery("optional"), enabled: false }]) {
    assert.deepEqual(handoversIn(settings, BREST), followsStore);
  }
  // A store that delivers every booking but cannot: unavailable as the store's own products.
  assert.deepEqual(
    handoversIn({ ...delivery("required"), perProductDeliveryModeEnabled: false }, NOWHERE),
    {
      inherit: "delivery unavailable",
      pickup_only: "delivery unavailable",
      delivery_only: "delivery unavailable",
      optional: "delivery unavailable",
    },
  );
});

test("the dashboard assistant reads a kept mode as applied or not, with the handover it gives now", () => {
  const on = getDeliveryAvailability(delivery("optional"), BREST);
  assert.deepEqual(productDeliveryFacts("delivery_only", on), {
    deliveryMode: "delivery_only",
    deliveryModeApplies: true,
    handover: "delivery required",
  });

  for (const settings of [
    { ...delivery("optional"), perProductDeliveryModeEnabled: false },
    { ...delivery("optional"), enabled: false },
  ]) {
    const off = getDeliveryAvailability(settings, BREST);
    assert.deepEqual(productDeliveryFacts("delivery_only", off), {
      deliveryMode: "delivery_only",
      deliveryModeApplies: false,
      handover: null,
    });
    assert.deepEqual(productDeliveryFacts("pickup_only", off), {
      deliveryMode: "pickup_only",
      deliveryModeApplies: false,
      handover: null,
    });
  }
});

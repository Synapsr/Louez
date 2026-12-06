import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import type { ReactNode } from "react";
import { NextIntlClientProvider } from "next-intl";

import type { DeliverySettings, ProductDeliveryMode } from "@louez/types";
import { getDeliveryAvailability, resolveCartDeliveryPolicy } from "@louez/utils";

import { CartDeliveryPolicyAlert } from "@/components/storefront/cart/cart-delivery-policy-alert";
import type { ProductPageStore } from "@/lib/storefront/product-page.loader";
import { mount } from "@/lib/testing/dom";
import messages from "@/messages/en.json";

import { ProductDeliveryBadge } from "./product-delivery-badge";
import { ProductRentalInformation } from "./product-rental-information";

// What the storefront shows of each product's delivery mode: a badge only on
// a product that sets its own, the pickup and delivery it really offers, and
// the reason a cart cannot be booked as one reservation.

const DELIVERY: DeliverySettings = {
  enabled: true,
  mode: "optional",
  pricePerKm: 1.5,
  minimumFee: 10,
  maximumDistance: null,
  freeDeliveryThreshold: null,
};
const BREST = { latitude: "48.3904000", longitude: "-4.4861000" };

let unmounts: Array<() => void> = [];
afterEach(() => {
  for (const unmount of unmounts) unmount();
  unmounts = [];
});

const render = (node: ReactNode) => {
  const view = mount(
    <NextIntlClientProvider locale="en" timeZone="Europe/Paris" messages={messages}>
      {node}
    </NextIntlClientProvider>,
  );
  unmounts.push(view.unmount);
  return view.container;
};

const store = (
  delivery: DeliverySettings | undefined,
  place: { latitude: string | null; longitude: string | null } = BREST,
): ProductPageStore => ({
  id: "store",
  name: "Atelier",
  slug: "atelier",
  currency: "EUR",
  address: "12 quai de la Douane, Brest",
  ...place,
  reservationMode: "request",
  settings: { reservationMode: "request", advanceNoticeMinutes: 0, delivery },
  theme: { mode: "light", primaryColor: "#10b981" },
  demoVertical: null,
  allowSearchIndexing: true,
});

const { deliveryBadge, rentalInformation } = messages.storefront.product;

test("a badge only on a product that sets its own pickup or delivery", () => {
  const badgeOf = (deliveryMode: ProductDeliveryMode | undefined) =>
    render(<ProductDeliveryBadge deliveryMode={deliveryMode} />).textContent;

  assert.equal(badgeOf("pickup_only"), deliveryBadge.pickupOnly);
  assert.equal(badgeOf("delivery_only"), deliveryBadge.deliveryOnly);
  assert.equal(badgeOf("inherit"), "");
  assert.equal(badgeOf("optional"), "");
  assert.equal(badgeOf(undefined), "");
});

test("the rental information offers what the product allows, as checkout does", () => {
  const informationOf = (
    deliveryMode: ProductDeliveryMode,
    pageStore: ProductPageStore = store(DELIVERY),
  ) =>
    render(<ProductRentalInformation store={pageStore} deliveryMode={deliveryMode} />)
      .textContent ?? "";

  const inherit = informationOf("inherit");
  assert.ok(inherit.includes(rentalInformation.pickup));
  assert.ok(inherit.includes(rentalInformation.optional));

  const pickupOnly = informationOf("pickup_only");
  assert.ok(pickupOnly.includes(rentalInformation.pickup));
  assert.ok(!pickupOnly.includes(rentalInformation.optional));

  const deliveryOnly = informationOf("delivery_only");
  assert.ok(!deliveryOnly.includes(rentalInformation.pickup));
  assert.ok(deliveryOnly.includes(rentalInformation.required));

  // A store that delivers every booking still hands a pickup-only product over.
  const required = store({ ...DELIVERY, mode: "required" });
  assert.ok(informationOf("inherit", required).includes(rentalInformation.required));
  assert.ok(!informationOf("inherit", required).includes(rentalInformation.pickup));
  assert.ok(informationOf("pickup_only", required).includes(rentalInformation.pickup));

  // Without coordinates, checkout cannot deliver: no delivery is promised.
  const noCoordinates = store(DELIVERY, { latitude: null, longitude: null });
  assert.ok(!informationOf("inherit", noCoordinates).includes(rentalInformation.optional));
});

test("the cart says which products cannot share a reservation, and nothing otherwise", () => {
  const availability = getDeliveryAvailability(DELIVERY, BREST);
  const policyOf = (
    ...products: Array<{ id: string; name: string; deliveryMode: ProductDeliveryMode }>
  ) => resolveCartDeliveryPolicy(products, availability);

  const conflict = render(
    <CartDeliveryPolicyAlert
      policy={policyOf(
        { id: "bike", name: "Cargo bike", deliveryMode: "pickup_only" },
        { id: "stage", name: "Stage", deliveryMode: "delivery_only" },
        { id: "tent", name: "Tent", deliveryMode: "inherit" },
      )}
    />,
  );
  assert.equal(
    conflict.querySelector("[role=alert]")?.textContent,
    "These products cannot be booked together. Pickup only: Cargo bike. Delivery required: Stage. Make two separate reservations.",
  );

  const bookable = render(
    <CartDeliveryPolicyAlert
      policy={policyOf(
        { id: "bike", name: "Cargo bike", deliveryMode: "pickup_only" },
        { id: "tent", name: "Tent", deliveryMode: "inherit" },
      )}
    />,
  );
  assert.equal(bookable.querySelector("[role=alert]"), null);

  const undeliverable = render(
    <CartDeliveryPolicyAlert
      policy={resolveCartDeliveryPolicy(
        [{ id: "stage", name: "Stage", deliveryMode: "delivery_only" }],
        getDeliveryAvailability(undefined, BREST),
      )}
    />,
  );
  assert.match(
    undeliverable.textContent ?? "",
    /^Delivery required: Stage\. The store is not delivering/,
  );
});

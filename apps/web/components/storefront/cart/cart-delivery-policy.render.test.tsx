import "@/lib/testing/install-dom";
// Before the cart, which builds the oRPC client with the `fetch` it finds.
import { controlledRpc } from "@/lib/testing/fake-fetch";

import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";

import { getDeliveryAvailability } from "@louez/utils";

import { CartProvider, useCartState } from "@/contexts/cart-context";
import { StoreProvider } from "@/contexts/store-context";
import { mount, settle, tick } from "@/lib/testing/dom";
import { getCartStorageKey } from "@/lib/utils/util.cart-storage";
import messages from "@/messages/en.json";

import { CartDeliveryPolicyAlert } from "./cart-delivery-policy-alert";

// A cart restored from this browser's storage holds no delivery mode: until
// the catalog answers, its lines would read as following the store. In a
// store that delivers every booking without coordinates, that guess says
// the tent cannot be delivered; the catalog says it is picked up. Nothing is
// said before the catalog answers.

const STORE = "store";
const RESOLVE_DEBOUNCE_MS = 250;
// A store delivering every booking, with no coordinates: it cannot deliver.
// It lets its products set their own mode.
const UNDELIVERABLE = getDeliveryAvailability(
  {
    enabled: true,
    perProductDeliveryModeEnabled: true,
    mode: "required",
    pricePerKm: 1,
    minimumFee: 5,
    maximumDistance: null,
    freeDeliveryThreshold: null,
  },
  { latitude: null, longitude: null },
);

const storedCart = JSON.stringify({
  storeSlug: "shop",
  lines: [{ lineId: "line_tent", productId: "tent", productName: "Tent", quantity: 1 }],
  period: { startDate: "2030-06-01T09:00:00.000Z", endDate: "2030-06-03T09:00:00.000Z" },
  pricingMode: "day",
});

const resolvedTent = {
  status: "resolved",
  lineId: "line_tent",
  productId: "tent",
  productName: "Tent",
  productImage: null,
  price: 10,
  deposit: 0,
  maxQuantity: 5,
  quantity: 1,
  pricingKind: "duration",
  stockKind: "returnable",
  required: false,
  requiredQuantity: null,
  requiredAccessories: [],
  pricingMode: "day",
  productPricingMode: "day",
  basePeriodMinutes: null,
  enforceStrictTiers: false,
  pricingTiers: [],
  combination: null,
};

const PolicyProbe = () => {
  const { deliveryPolicy } = useCartState();
  return (
    <div data-policy={deliveryPolicy?.kind ?? "pending"}>
      {deliveryPolicy ? <CartDeliveryPolicyAlert policy={deliveryPolicy} /> : null}
    </div>
  );
};

let unmount = () => {};
beforeEach(() => {
  mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"], now: 0 });
  window.localStorage.clear();
  window.localStorage.setItem(getCartStorageKey("shop"), storedCart);
});
afterEach(() => {
  unmount();
  mock.timers.reset();
});

const renderCart = () => {
  const calls = controlledRpc();
  const view = mount(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <NextIntlClientProvider locale="en" timeZone="Europe/Paris" messages={messages}>
        <StoreProvider
          storeId={STORE}
          currency="EUR"
          storeSlug="shop"
          storeName="Shop"
          deliveryAvailability={UNDELIVERABLE}
        >
          <CartProvider>
            <PolicyProbe />
          </CartProvider>
        </StoreProvider>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  unmount = view.unmount;
  return {
    calls,
    policy: () => view.container.querySelector("[data-policy]")?.getAttribute("data-policy"),
    alert: () => view.container.querySelector("[role=alert]"),
  };
};

/** The resolution's answer reaches its observers on the next turn of the clock. */
const answered = async () => {
  await settle();
  await tick(10);
  await settle();
};

test("a restored cart says nothing of its delivery until the catalog gives its lines' modes", async () => {
  const cart = renderCart();
  await settle();
  await tick(RESOLVE_DEBOUNCE_MS);
  await settle();

  assert.equal(cart.policy(), "pending");
  assert.equal(cart.alert(), null, "no guess is said");

  const resolve = cart.calls.find((call) => call.endpoint === "resolve");
  assert.ok(resolve, "the catalog is asked");
  resolve.answer.resolve({ lines: [{ ...resolvedTent, deliveryMode: "pickup_only" }] });
  await answered();

  assert.equal(cart.policy(), "pickup_only");
  assert.equal(cart.alert(), null);
});

test("a catalog that cannot be read leaves the delivery unknown, never guessed", async () => {
  const cart = renderCart();
  await settle();
  await tick(RESOLVE_DEBOUNCE_MS);
  await settle();

  const resolve = cart.calls.find((call) => call.endpoint === "resolve");
  assert.ok(resolve);
  resolve.answer.reject(new Error("the catalog is unreachable"));
  await answered();

  assert.equal(cart.policy(), "pending");
  assert.equal(cart.alert(), null);
});

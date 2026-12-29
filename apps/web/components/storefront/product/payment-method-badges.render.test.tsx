import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { NextIntlClientProvider } from "next-intl";

import { StoreProvider } from "@/contexts/store-context";
import { mount } from "@/lib/testing/dom";
import messages from "@/messages/en.json";

import { PaymentMethodBadges } from "./payment-method-badges";

let unmount: (() => void) | null = null;
afterEach(() => {
  unmount?.();
  unmount = null;
});

const render = (stripeCheckout: boolean) => {
  ({ unmount } = mount(
    <NextIntlClientProvider locale="en" timeZone="Europe/Paris" messages={messages}>
      <StoreProvider
        storeId="store"
        storeSlug="shop"
        storeName="Shop"
        currency="EUR"
        stripeCheckout={stripeCheckout}
      >
        <PaymentMethodBadges showSecureLabel />
      </StoreProvider>
    </NextIntlClientProvider>,
  ));
};
const secureLabel = () =>
  document.body.textContent?.includes(messages.storefront.product.securePaymentLabel);

test("Stripe's page takes these means: they are shown", () => {
  render(true);
  assert.ok(document.querySelector('[aria-label="Apple Pay"]'));
  assert.ok(secureLabel());
});

test("another processor's means are set there: Louez names none", () => {
  render(false);
  assert.equal(document.querySelector("svg[role=img]"), null);
  assert.ok(secureLabel());
});

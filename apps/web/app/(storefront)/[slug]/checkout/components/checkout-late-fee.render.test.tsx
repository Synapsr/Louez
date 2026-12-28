import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { act } from "react";
import { NextIntlClientProvider } from "next-intl";

import type { LateFeeRule } from "@louez/types";

import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { StoreProvider } from "@/contexts/store-context";
import { mount, settle } from "@/lib/testing/dom";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import messages from "@/messages/en.json";

import { CheckoutLateFee } from "./checkout-late-fee";

// Before booking, the customer reads what bringing the items back late costs:
// one line, its grace period and cap in the "?". The recap and, on a phone, the
// confirmation step both show it.

let unmount: (() => void) | null = null;
afterEach(() => {
  unmount?.();
  unmount = null;
});

const show = async (lateFeeRule: LateFeeRule | null) => {
  const mounted = mount(
    <PublicEnvProvider
      config={publicEnvSchema.parse({
        NEXT_PUBLIC_APP_URL: "https://app.louez.test",
        NEXT_PUBLIC_APP_DOMAIN: "louez.test",
      })}
    >
      <NextIntlClientProvider locale="en" timeZone="Europe/Paris" messages={messages}>
        <StoreProvider
          storeId="store_late"
          currency="EUR"
          storeSlug="late"
          storeName="Late"
          lateFeeRule={lateFeeRule}
        >
          <CheckoutLateFee />
        </StoreProvider>
      </NextIntlClientProvider>
    </PublicEnvProvider>,
  );
  unmount = mounted.unmount;
  await settle();
  return mounted.container;
};

test("an amount per day shows on its line, the rest in the help", async () => {
  const container = await show({
    method: "fixed_per_day",
    amount: "15.00",
    graceMinutes: 60,
    cap: "100.00",
  });
  assert.equal(container.textContent, "Late return€15.00 per day");
  const help = container.querySelector("button");
  assert.equal(help?.getAttribute("aria-label"), messages.common.lateFee.helpLabel);
  await act(async () => help?.click());
  await settle();
  const said = document.body.textContent ?? "";
  assert.match(said, /€15\.00 per day started/);
  assert.match(said, /never charged: 1 hour/);
  assert.match(said, /Never more than €100\.00/);
});

test("at the rental rate, the line says so without an amount", async () => {
  const container = await show({
    method: "rental_rate",
    amount: null,
    graceMinutes: 0,
    cap: null,
  });
  assert.equal(container.textContent, "Late returnat the rental rate");
});

test("a store that charges nothing shows nothing", async () => {
  assert.equal((await show(null)).textContent, "");
});

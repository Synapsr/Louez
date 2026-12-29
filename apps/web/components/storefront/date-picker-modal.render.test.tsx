import "@/lib/testing/install-dom";
// Before the cart, which builds the oRPC client with the `fetch` it finds.
import { controlledRpc } from "@/lib/testing/fake-fetch";

import assert from "node:assert/strict";
import { afterEach, before, beforeEach, mock, test } from "node:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";

import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { CartProvider } from "@/contexts/cart-context";
import { StoreProvider } from "@/contexts/store-context";
import { mount, settle } from "@/lib/testing/dom";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import messages from "@/messages/en.json";

// "Change dates" at the checkout checks the store's longest rental as the
// product page does, and names it in words.

mock.module("next/navigation", {
  namedExports: { useRouter: () => ({ push: () => {} }) },
});

let DatePickerModal: typeof import("./date-picker-modal").DatePickerModal;
before(async () => {
  ({ DatePickerModal } = await import("./date-picker-modal"));
});

const DAY = 24 * 60;

let unmount = () => {};
let queryClient: QueryClient | null = null;
beforeEach(() => {
  // Monday 3 June 2030, 09:45 in Paris.
  mock.timers.enable({ apis: ["setTimeout", "Date"], now: new Date("2030-06-03T07:45:00.000Z") });
});
afterEach(() => {
  unmount();
  unmount = () => {};
  queryClient?.clear();
  queryClient = null;
  document.body.innerHTML = "";
  mock.timers.reset();
});

/** The sheet opened on the cart's period: Monday 10 June 09:00 to Saturday 15 June 18:00. */
const openSheet = async (maxRentalMinutes: number | null) => {
  controlledRpc();
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  ({ unmount } = mount(
    <PublicEnvProvider
      config={publicEnvSchema.parse({
        NEXT_PUBLIC_APP_URL: "https://app.louez.test",
        NEXT_PUBLIC_APP_DOMAIN: "louez.test",
      })}
    >
      <QueryClientProvider client={queryClient}>
        <NextIntlClientProvider locale="en" timeZone="Europe/Paris" messages={messages}>
          <StoreProvider storeId="store" currency="EUR" storeSlug="shop" storeName="Shop">
            <CartProvider>
              <DatePickerModal
                storeSlug="shop"
                pricingMode="day"
                minRentalMinutes={DAY}
                maxRentalMinutes={maxRentalMinutes}
                timezone="Europe/Paris"
                isOpen
                onClose={() => {}}
                initialStartDate="2030-06-10T07:00:00.000Z"
                initialEndDate="2030-06-15T16:00:00.000Z"
                redirectOnSubmit={false}
              />
            </CartProvider>
          </StoreProvider>
        </NextIntlClientProvider>
      </QueryClientProvider>
    </PublicEnvProvider>,
  ));
  await settle();
};

/** The one line under the times. */
const line = () => {
  const regions = document.querySelectorAll('[role="status"][aria-atomic="true"]');
  assert.equal(regions.length, 1, "one line under the times");
  return regions[0]?.textContent;
};

test("a period longer than the store allows names its longest rental in words", async () => {
  await openSheet(3 * DAY);
  assert.equal(line(), "The maximum rental duration is 3 days.");

  unmount();
  await openSheet(null);
  assert.equal(line(), "", "no limit, nothing to say");
});

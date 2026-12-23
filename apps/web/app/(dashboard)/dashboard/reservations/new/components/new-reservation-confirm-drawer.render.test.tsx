import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, test } from "node:test";
import { NextIntlClientProvider } from "next-intl";

import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { StoreProvider } from "@/contexts/store-context";
import { locales } from "@/i18n/config";
import { mount, settle } from "@/lib/testing/dom";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import messages from "@/messages/en.json";
import nlMessages from "@/messages/nl.json";

import { NewReservationConfirmDrawer } from "./new-reservation-confirm-drawer";

// The recap before a reservation is written. Sent as a quote, it says the
// stock is not held yet: availability is checked when the quote is accepted.

const words = messages.dashboard.reservations.manualForm;

let unmount = () => {};
afterEach(() => {
  unmount();
  document.body.innerHTML = "";
});

const renderDrawer = async (asQuote: boolean) => {
  const view = mount(
    <PublicEnvProvider
      config={publicEnvSchema.parse({
        NEXT_PUBLIC_APP_URL: "https://app.example.com",
        NEXT_PUBLIC_APP_DOMAIN: "example.com",
      })}
    >
      <NextIntlClientProvider locale="en" timeZone="Europe/Paris" messages={messages}>
        <NewReservationConfirmDrawer
          position="right"
          open
          onOpenChange={() => {}}
          asQuote={asQuote}
          isSubmitting={false}
          onConfirm={() => {}}
          customer={undefined}
          isNewCustomer={false}
          startDate={undefined}
          endDate={undefined}
          durationLabel=""
          timezone="Europe/Paris"
          itemLines={[]}
          outboundLeg={null}
          returnLeg={null}
          subtotal={0}
          tulipInsurance={{ state: "none" }}
          deliveryFee={0}
          discountAmount={0}
          deposit={0}
          total={0}
          taxDisplay={null}
          willSendConfirmationEmail
          periodWarnings={[]}
          availabilityWarnings={[]}
        />
      </NextIntlClientProvider>
    </PublicEnvProvider>,
  );
  unmount = view.unmount;
  await settle();
  const text = document.querySelector('[role="dialog"]')?.textContent ?? "";
  assert.ok(text.includes(words.confirmDrawer.emailOn), "the drawer is open");
  return text;
};

test("sent as a quote, the recap says the stock stays available until acceptance", async () => {
  const text = await renderDrawer(true);
  assert.ok(text.includes(words.confirmDrawer.titleQuote));
  assert.ok(text.includes(words.confirmDrawer.quoteHoldsNoStock));
});

test("created as a reservation, the recap says nothing about quotes", async () => {
  const text = await renderDrawer(false);
  assert.ok(text.includes(words.confirmDrawer.title));
  assert.ok(!text.includes(words.confirmDrawer.quoteHoldsNoStock));
});

test("every language has the quote's stock hint", () => {
  assert.equal(locales.length, 13);
  for (const locale of locales) {
    const catalog: typeof messages = JSON.parse(
      readFileSync(new URL(`../../../../../../messages/${locale}.json`, import.meta.url), "utf8"),
    );
    const hint = catalog.dashboard.reservations.manualForm.quoteStockHint;
    assert.ok(hint?.trim(), locale);
  }
});

test("the amounts read in the store's currency and the page's format locale", async () => {
  const view = mount(
    <PublicEnvProvider
      config={publicEnvSchema.parse({
        NEXT_PUBLIC_APP_URL: "https://app.example.com",
        NEXT_PUBLIC_APP_DOMAIN: "example.com",
      })}
    >
      <NextIntlClientProvider locale="nl" timeZone="America/New_York" messages={nlMessages}>
        <StoreProvider
          storeId="store_us"
          currency="USD"
          storeSlug="store-us"
          storeName="Store US"
          timezone="America/New_York"
        >
          <NewReservationConfirmDrawer
            position="right"
            open
            onOpenChange={() => {}}
            asQuote={false}
            isSubmitting={false}
            onConfirm={() => {}}
            customer={undefined}
            isNewCustomer={false}
            startDate={undefined}
            endDate={undefined}
            durationLabel=""
            timezone="America/New_York"
            itemLines={[]}
            outboundLeg={null}
            returnLeg={null}
            subtotal={1234.5}
            tulipInsurance={{ state: "none" }}
            deliveryFee={0}
            discountAmount={0}
            deposit={200}
            total={1234.5}
            taxDisplay={null}
            willSendConfirmationEmail
            periodWarnings={[]}
            availabilityWarnings={[]}
          />
        </StoreProvider>
      </NextIntlClientProvider>
    </PublicEnvProvider>,
  );
  unmount = view.unmount;
  await settle();
  // Intl spaces made plain, to compare as read.
  const text = (document.querySelector('[role="dialog"]')?.textContent ?? "").replace(/\s/g, " ");
  assert.ok(text.includes("US$ 1.234,50"), text);
  assert.ok(text.includes("US$ 200,00"), text);
  assert.ok(!text.includes("€"), "no euro in a dollar store");
});

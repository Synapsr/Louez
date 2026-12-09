import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";
import { NextIntlClientProvider } from "next-intl";

import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { StoreProvider } from "@/contexts/store-context";
import { mount } from "@/lib/testing/dom";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import messages from "@/messages/en.json";

import type { HomeReservation } from "./home-types";

// A pending request on the dashboard home shows its total in the currency the
// reservation was written in, and in the store's own currency for an older
// reservation that has none: never in a currency the store does not use.

// A link as the page renders it, without the app's router.
mock.module("next/link", {
  defaultExport: ({ href, children, ...props }: { href: string; children?: unknown }) => (
    <a {...props} href={href}>
      {children as never}
    </a>
  ),
});

let ActivityListItem: typeof import("./activity-list-item").ActivityListItem;
before(async () => {
  ({ ActivityListItem } = await import("./activity-list-item"));
});

const reservation: HomeReservation = {
  id: "reservation",
  number: "1042",
  startDate: new Date("2026-12-10T09:00:00.000Z"),
  endDate: new Date("2026-12-12T18:00:00.000Z"),
  totalAmount: "1250.50",
  customer: { firstName: "Ada", lastName: "Lovelace" },
  items: [{ id: "item", product: { name: "Kayak" } }],
};

const renderRow = (storeCurrency: string, row: HomeReservation) =>
  mount(
    <PublicEnvProvider
      config={publicEnvSchema.parse({
        NEXT_PUBLIC_APP_URL: "https://app.louez.test",
        NEXT_PUBLIC_APP_DOMAIN: "louez.test",
      })}
    >
      <NextIntlClientProvider locale="en" messages={messages}>
        <StoreProvider storeId="store" currency={storeCurrency} storeSlug="shop" storeName="Shop">
          <ActivityListItem reservation={row} accent="pending" source="home_pending" showAmount />
        </StoreProvider>
      </NextIntlClientProvider>
    </PublicEnvProvider>,
  );

let unmount: (() => void) | null = null;
afterEach(() => {
  unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

test("a reservation written in dollars shows its total in dollars", () => {
  const view = renderRow("USD", { ...reservation, currency: "USD" });
  unmount = view.unmount;

  const text = view.container.textContent ?? "";
  assert.match(text, /\$1,250\.50/);
  assert.doesNotMatch(text, /€/);
});

test("a reservation without its own currency shows the store's", () => {
  const view = renderRow("USD", { ...reservation, currency: null });
  unmount = view.unmount;

  const text = view.container.textContent ?? "";
  assert.match(text, /\$1,250\.50/);
  assert.doesNotMatch(text, /€/);
});

test("a reservation keeps the currency it was written in after the store changed its own", () => {
  const view = renderRow("EUR", { ...reservation, currency: "USD" });
  unmount = view.unmount;

  const text = view.container.textContent ?? "";
  assert.match(text, /\$1,250\.50/);
  assert.doesNotMatch(text, /€/);
});

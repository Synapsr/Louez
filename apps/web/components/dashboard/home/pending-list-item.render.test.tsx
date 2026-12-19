import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";
import { NextIntlClientProvider } from "next-intl";

import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { StoreProvider } from "@/contexts/store-context";
import { mount } from "@/lib/testing/dom";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import messages from "@/messages/en.json";

import type { PendingHomeReservation } from "./home-types";

// A request on the home's requests card shows its total in the currency the
// reservation was written in (the store's for an older one that has none), and
// its number, as prod's row did.

mock.module("next/link", {
  defaultExport: ({ href, children, ...props }: { href: string; children?: unknown }) => (
    <a {...props} href={href}>
      {children as never}
    </a>
  ),
});

let PendingListItem: typeof import("./pending-list-item").PendingListItem;
before(async () => {
  ({ PendingListItem } = await import("./pending-list-item"));
});

const now = new Date("2026-12-01T09:00:00.000Z");
const reservation: PendingHomeReservation = {
  id: "reservation",
  number: "2026-1042",
  startDate: new Date("2026-12-10T09:00:00.000Z"),
  endDate: new Date("2026-12-12T18:00:00.000Z"),
  createdAt: new Date("2026-11-30T09:00:00.000Z"),
  urgency: null,
  totalAmount: "1250.50",
  customer: { firstName: "Ada", lastName: "Lovelace" },
  items: [{ id: "item", product: { name: "Kayak" } }],
};

const renderRow = (storeCurrency: string, row: PendingHomeReservation) =>
  mount(
    <PublicEnvProvider
      config={publicEnvSchema.parse({
        NEXT_PUBLIC_APP_URL: "https://app.louez.test",
        NEXT_PUBLIC_APP_DOMAIN: "louez.test",
      })}
    >
      <NextIntlClientProvider locale="en" messages={messages} timeZone="Europe/Paris" now={now}>
        <StoreProvider storeId="store" currency={storeCurrency} storeSlug="shop" storeName="Shop">
          <PendingListItem reservation={row} timeZone="Europe/Paris" now={now} />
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

test("a request written in Swiss francs shows its total in francs, never in euros", () => {
  const view = renderRow("CHF", { ...reservation, currency: "CHF" });
  unmount = view.unmount;
  const text = view.container.textContent ?? "";
  assert.match(text, /CHF\s?1,250\.50/);
  assert.doesNotMatch(text, /€/);
});

test("a request without its own currency shows the store's", () => {
  const view = renderRow("GBP", { ...reservation, currency: null });
  unmount = view.unmount;
  const text = view.container.textContent ?? "";
  assert.match(text, /£1,250\.50/);
  assert.doesNotMatch(text, /€/);
});

test("a request shows its reservation number", () => {
  const view = renderRow("EUR", reservation);
  unmount = view.unmount;
  assert.match(view.container.textContent ?? "", /#2026-1042/);
});

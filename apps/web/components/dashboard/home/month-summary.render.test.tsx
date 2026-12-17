import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";
import { NextIntlClientProvider } from "next-intl";

import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { StoreProvider } from "@/contexts/store-context";
import { mount } from "@/lib/testing/dom";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import messages from "@/messages/en.json";

import type { StoreMetrics } from "./home-types";

// The home's month: what came in, in the store's currency (prod), never in
// euros for a store that counts in another one.

mock.module("next/link", {
  defaultExport: ({ href, children, ...props }: { href: string; children?: unknown }) => (
    <a {...props} href={href}>
      {children as never}
    </a>
  ),
});

let MonthSummary: typeof import("./month-summary").MonthSummary;
before(async () => {
  ({ MonthSummary } = await import("./month-summary"));
});

const metrics: StoreMetrics = {
  productCount: 3,
  activeProductCount: 3,
  draftProductCount: 0,
  customerCount: 4,
  newCustomersThisMonth: 2,
  totalReservations: 6,
  reservationsThisMonth: 3,
  completedReservations: 2,
  pendingReservations: 1,
  confirmedReservations: 1,
  ongoingReservations: 1,
  todaysDepartures: 0,
  todaysReturns: 0,
  overdueDepartures: 0,
  overdueReturns: 0,
  monthlyRevenue: 1250.5,
  previousPeriodRevenue: 1000,
  monthSeries: { revenue: [0, 1250.5], reservations: [0, 3], customers: [0, 2] },
};

let unmount: (() => void) | null = null;
afterEach(() => {
  unmount?.();
  unmount = null;
  document.body.innerHTML = "";
});

test("a store counting in pounds sees its month's revenue in pounds", () => {
  const view = mount(
    <PublicEnvProvider
      config={publicEnvSchema.parse({
        NEXT_PUBLIC_APP_URL: "https://app.louez.test",
        NEXT_PUBLIC_APP_DOMAIN: "louez.test",
      })}
    >
      <NextIntlClientProvider locale="en" messages={messages}>
        <StoreProvider storeId="store" currency="GBP" storeSlug="shop" storeName="Shop">
          <MonthSummary metrics={metrics} />
        </StoreProvider>
      </NextIntlClientProvider>
    </PublicEnvProvider>,
  );
  unmount = view.unmount;
  const text = view.container.textContent ?? "";
  assert.match(text, /£1,250\.50/);
  assert.doesNotMatch(text, /€/);
});

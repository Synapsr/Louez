import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";

import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import type { MultiStoreMetrics, StorePerformance } from "@/lib/dashboard/multi-store-metrics";
import { mount, settle } from "@/lib/testing/dom";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import messages from "@/messages/nl.json";

import { AggregateStats } from "./aggregate-stats";
import { StoresTable } from "./stores-table";

// The multi-store view reads each amount in its store's currency and in the
// page's format locale: a Dutch page over dollar stores says "US$ 1.234,50",
// never the "1 234,50 €" of a French euro default.

let unmount = () => {};
afterEach(() => {
  unmount();
  document.body.innerHTML = "";
});

/** Intl spaces made plain, to compare as read. */
const text = () => (document.body.textContent ?? "").replace(/\s/g, " ");

const render = async (node: ReactNode) => {
  const view = mount(
    <PublicEnvProvider
      config={publicEnvSchema.parse({
        NEXT_PUBLIC_APP_URL: "https://app.example.com",
        NEXT_PUBLIC_APP_DOMAIN: "example.com",
      })}
    >
      <NextIntlClientProvider locale="nl" timeZone="Europe/Amsterdam" messages={messages}>
        {node}
      </NextIntlClientProvider>
    </PublicEnvProvider>,
  );
  unmount = view.unmount;
  await settle();
};

const metrics = (currency: string | null): MultiStoreMetrics => ({
  totalRevenue: 1234.5,
  currency,
  previousPeriodRevenue: 1000,
  revenueGrowth: 23.45,
  totalReservations: 12,
  pendingReservations: 0,
  totalCustomers: 30,
  newCustomers: 0,
  storeCount: 2,
});

const statsTranslations = {
  totalRevenue: "Revenue",
  reservations: "Reservations",
  pending: "pending",
  customers: "Customers",
  newCustomers: "new",
};

test("the total of stores in one currency reads in it, in the page's locale", async () => {
  await render(
    <AggregateStats
      metrics={metrics("USD")}
      translations={statsTranslations}
      vsPreviousPeriod=""
    />,
  );
  assert.ok(text().includes("US$ 1.234,50"), text());
  assert.ok(!text().includes("€"), "no euro on dollar stores");
});

test("the total of stores in several currencies reads as a bare number", async () => {
  await render(
    <AggregateStats metrics={metrics(null)} translations={statsTranslations} vsPreviousPeriod="" />,
  );
  assert.ok(text().includes("1.234,50"), text());
  assert.ok(!text().includes("€") && !text().includes("$"), text());
});

const store = (patch: Partial<StorePerformance>): StorePerformance => ({
  storeId: "store_a",
  storeName: "Store A",
  storeSlug: "store-a",
  logoUrl: null,
  planSlug: "pro",
  planName: "Pro",
  revenue: 0,
  currency: "EUR",
  revenueChange: 0,
  reservations: 0,
  pendingReservations: 0,
  customers: 0,
  ...patch,
});

test("each store's revenue reads in its own currency", async () => {
  await render(
    <StoresTable
      readOnly
      stores={[
        store({ storeId: "store_us", storeName: "Store US", revenue: 1234.5, currency: "USD" }),
        store({ storeId: "store_eu", storeName: "Store EU", revenue: 99, currency: "EUR" }),
      ]}
      translations={{
        title: "Stores",
        store: "Store",
        plan: "Plan",
        revenue: "Revenue",
        change: "Change",
        reservations: "Reservations",
        pending: "pending",
        customers: "Customers",
        goToStore: "Open",
      }}
    />,
  );
  assert.ok(text().includes("US$ 1.234,50"), text());
  assert.ok(text().includes("€ 99,00"), text());
});

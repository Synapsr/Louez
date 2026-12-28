import "@/lib/testing/install-dom";
import { setFetchHandler } from "@/lib/testing/fake-fetch";

import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { act, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";

import { KeyboardShortcutsProvider } from "@/components/shared/keyboard-shortcuts-provider";
import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { mount, settle, typeInto } from "@/lib/testing/dom";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import messages from "@/messages/en.json";

import type { ArchivedReservation } from "./reservation-archive.types";

// The archive's page: each archived reservation with its own status, number,
// customer, rental dates, amounts and archive date, as a table from the small
// breakpoint up and as cards on a phone, each linking to its page with the
// way back; and its search and year filter.

// A `next/link` schedules its prefetch on `self`; the search field's shortcut
// loads the product analytics, which read `location` when they load: the
// components are loaded once both are there.
Object.assign(globalThis, { self: window, location: window.location });
const loadList = async () => (await import("./reservation-archive-list")).ReservationArchiveList;
const loadFilters = async () =>
  (await import("./reservation-archive-filters")).ReservationArchiveFilters;

const words = messages.dashboard.reservations;
const RETURN_TO = "/dashboard/reservations/archive?year=2030";

const archived = (values: Partial<ArchivedReservation>): ArchivedReservation => ({
  id: "res_archived_00000001",
  number: "2030-0042",
  status: "completed",
  source: "manual",
  startDate: new Date("2030-06-01T07:00:00.000Z"),
  endDate: new Date("2030-06-03T16:00:00.000Z"),
  pickupDayUnbilled: false,
  billedPeriod: null,
  createdAt: new Date("2030-05-01T07:00:00.000Z"),
  subtotalAmount: "70.00",
  depositAmount: "50.00",
  totalAmount: "70.00",
  deliveryFee: "0.00",
  deliveryFeeManual: false,
  depositStatus: null,
  depositAuthorizationExpiresAt: null,
  signedAt: null,
  signatureMethod: null,
  archivedAt: new Date("2030-07-01T10:00:00.000Z"),
  preparedAt: null,
  customer: {
    id: "cus_archived",
    firstName: "Ada",
    lastName: "Lovelace",
    email: "ada@example.test",
    links: { dashboard: "https://app.louez.test/dashboard/customers/cus_archived" },
  },
  rentalPaid: "70.00",
  paymentStatus: "paid",
  lateFeeDue: null,
  currency: "EUR",
  items: [],
  payments: [],
  links: { dashboard: "https://app.louez.test/dashboard/reservations/res_archived_00000001" },
  ...values,
});

beforeEach(() => {
  // The test reservation's badge asks which reservation is the store's test one: none.
  setFetchHandler(
    async () =>
      new Response(JSON.stringify({ json: { reservation: null } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
  );
});

let unmount: (() => void) | null = null;
afterEach(() => {
  unmount?.();
  unmount = null;
});

// No garbage collection timer: it would keep the test process alive.
const queryClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity },
      mutations: { gcTime: Infinity },
    },
  });

const render = (node: ReactNode) => {
  const mounted = mount(
    <PublicEnvProvider
      config={publicEnvSchema.parse({
        NEXT_PUBLIC_APP_URL: "https://app.louez.test",
        NEXT_PUBLIC_APP_DOMAIN: "louez.test",
      })}
    >
      <NextIntlClientProvider locale="en" timeZone="Europe/Paris" messages={messages}>
        <QueryClientProvider client={queryClient()}>
          <KeyboardShortcutsProvider initialShortcuts={{}}>{node}</KeyboardShortcutsProvider>
        </QueryClientProvider>
      </NextIntlClientProvider>
    </PublicEnvProvider>,
  );
  unmount = mounted.unmount;
  return mounted.container;
};

const textOf = (element: Element | null) => element?.textContent?.replace(/\s+/g, " ") ?? "";

test("each archived reservation shows its status, customer, dates, amounts and archive date", async () => {
  const items = [
    archived({}),
    archived({
      id: "res_archived_00000002",
      number: "2030-0043",
      status: "cancelled",
      customer: null,
      totalAmount: "120.00",
      rentalPaid: "0.00",
      // A cancelled reservation shows no payment status.
      paymentStatus: null,
      links: { dashboard: "https://app.louez.test/dashboard/reservations/res_archived_00000002" },
    }),
  ];
  const ReservationArchiveList = await loadList();
  const container = render(
    <ReservationArchiveList items={items} timezone="Europe/Paris" returnTo={RETURN_TO} />,
  );
  await settle();

  // From the small breakpoint up: a table, one row per reservation.
  const table = container.querySelector("table");
  assert.ok(table, "the table");
  assert.ok(table.closest(".hidden.sm\\:block"), "the table shows from the small breakpoint");
  const headers = [...table.querySelectorAll("th")].map((cell) => cell.textContent);
  assert.deepEqual(headers, [
    words.number,
    words.customer,
    words.dates,
    words.archive.statusColumn,
    words.total,
    words.archive.archivedOn,
  ]);
  const [first, second] = [...table.querySelectorAll("tbody tr")];
  const firstRow = textOf(first ?? null);
  for (const expected of [
    "#2030-0042",
    "Ada Lovelace",
    words.status.completed,
    "Jun 1, 9:00 AM → Jun 3, 6:00 PM",
    "Paid €70.00",
    "Jul 1, 2030",
  ]) {
    assert.ok(firstRow.includes(expected), `${expected} in ${firstRow}`);
  }
  assert.ok(/€\s?70\.00/.test(firstRow), firstRow);
  const secondRow = textOf(second ?? null);
  assert.ok(secondRow.includes(words.status.cancelled), "the original status, never hidden");
  assert.ok(secondRow.includes("Paid €0.00"), "its balance shows as it is");
  assert.ok(secondRow.includes("—"), "no customer to show");

  // On a phone: a card each, with the same facts.
  const cards = container.querySelector("ul.sm\\:hidden");
  assert.ok(cards, "the cards show below the small breakpoint");
  const cardItems = [...cards.querySelectorAll("li")];
  assert.equal(cardItems.length, 2);
  const firstCard = textOf(cardItems[0] ?? null);
  for (const expected of ["#2030-0042", "Ada Lovelace", words.status.completed, "Archived on"]) {
    assert.ok(firstCard.includes(expected), `${expected} in ${firstCard}`);
  }

  // Each leads to its page, which sends the user back to the archive as it was.
  const expectedHref = `/dashboard/reservations/res_archived_00000001?${new URLSearchParams({
    returnTo: RETURN_TO,
  })}`;
  for (const scope of [table, cards]) {
    const link = scope.querySelector<HTMLAnchorElement>(`a[href="${expectedHref}"]`);
    assert.ok(link, `a link to the reservation in ${scope.tagName}`);
  }
});

test("the filters search as typed and offer the archive's years", async () => {
  const searches: string[] = [];
  const years: Array<number | null> = [];
  const ReservationArchiveFilters = await loadFilters();
  const container = render(
    <ReservationArchiveFilters
      search=""
      year={null}
      years={[2031, 2030, 2029]}
      onSearchChange={(value) => searches.push(value)}
      onYearChange={(value) => years.push(value)}
    />,
  );
  const input = container.querySelector<HTMLInputElement>(
    `input[aria-label="${words.archive.searchPlaceholder}"]`,
  );
  assert.ok(input, "the search, by its name");
  assert.equal(input.placeholder, words.archive.searchPlaceholder);
  typeInto(input, "Lovelace");
  assert.deepEqual(searches, ["Lovelace"]);

  const trigger = container.querySelector<HTMLElement>(`[aria-label="${words.archive.yearLabel}"]`);
  assert.ok(trigger, "the year filter, by its name");
  assert.ok(textOf(trigger).includes(words.archive.allYears));
  act(() => trigger.click());
  await settle();
  const options = [...document.querySelectorAll('[role="option"]')].map((option) => textOf(option));
  assert.deepEqual(options, [words.archive.allYears, "2031", "2030", "2029"]);
  const option2030 = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
    (option) => textOf(option) === "2030",
  );
  act(() => option2030?.click());
  await settle();
  assert.deepEqual(years, [2030]);
});

test("a year asked for in the URL stays offered when the archive holds none", async () => {
  const ReservationArchiveFilters = await loadFilters();
  const container = render(
    <ReservationArchiveFilters
      search=""
      year={2027}
      years={[2030]}
      onSearchChange={() => {}}
      onYearChange={() => {}}
    />,
  );
  const trigger = container.querySelector(`[aria-label="${words.archive.yearLabel}"]`);
  assert.ok(textOf(trigger).includes("2027"));
});

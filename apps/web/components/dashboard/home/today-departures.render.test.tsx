import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import { NextIntlClientProvider } from "next-intl";
import { ArrowUpRight } from "lucide-react";

import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { mount, settle } from "@/lib/testing/dom";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import messages from "@/messages/en.json";

import type { HomeReservation } from "./home-types";

// Today's departures on the home: while the store marks reservations
// prepared, each row says whether it is; with preparation off, rows say
// nothing of it.

mock.module("next/link", {
  defaultExport: ({ href, children, ...props }: { href: string; children?: unknown }) => (
    <a {...props} href={href}>
      {children as never}
    </a>
  ),
});

// Loaded once the link is replaced.
const loadCard = () => import("./activity-card-view");

const words = messages.dashboard.home.activity;

const departure = (id: string, preparedAt: Date | null): HomeReservation => ({
  id,
  number: `2031-${id}`,
  startDate: new Date("2031-06-01T09:00:00Z"),
  endDate: new Date("2031-06-03T09:00:00Z"),
  preparedAt,
  totalAmount: "20.00",
  customer: { firstName: "Ada", lastName: "Lovelace" },
  items: [{ id: `item-${id}`, product: { name: "Kayak" } }],
});

let unmount: (() => void) | null = null;
afterEach(() => {
  unmount?.();
  unmount = null;
});

const render = async (showPreparation: boolean) => {
  const { ActivityCardView } = await loadCard();
  const mounted = mount(
    <PublicEnvProvider
      config={publicEnvSchema.parse({
        NEXT_PUBLIC_APP_URL: "https://app.louez.test",
        NEXT_PUBLIC_APP_DOMAIN: "louez.test",
      })}
    >
      <NextIntlClientProvider locale="en" timeZone="Europe/Paris" messages={messages}>
        <ActivityCardView
          title={words.departures}
          description={words.departuresDescription}
          icon={ArrowUpRight}
          accent="success"
          reservations={[
            departure("0001", new Date("2031-05-31T16:00:00Z")),
            departure("0002", null),
          ]}
          showPreparation={showPreparation}
          reservationSource="home_departure"
          emptyMessage={words.noDepartures}
          viewAllHref="/dashboard/reservations"
        />
      </NextIntlClientProvider>
    </PublicEnvProvider>,
  );
  unmount = mounted.unmount;
  await settle();
};

/** Each row's text, in order. */
const rows = () =>
  [...document.querySelectorAll("a[href*='/dashboard/reservations/']")].map(
    (row) => row.textContent?.replace(/\s+/g, " ") ?? "",
  );

test("preparation on: each departure says whether it is prepared", async () => {
  await render(true);
  const [prepared, notPrepared] = rows();
  assert.ok(prepared?.includes(words.prepared), prepared);
  assert.ok(!prepared?.includes(words.notPrepared), prepared);
  assert.ok(notPrepared?.includes(words.notPrepared), notPrepared);
});

test("preparation off: departures say nothing of it", async () => {
  await render(false);
  assert.equal(rows().length, 2);
  for (const row of rows()) {
    assert.ok(!row.includes(words.prepared) && !row.includes(words.notPrepared), row);
  }
});

// The shared UI package loads with the classic JSX runtime: the DOM setup gives it React.
import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { test } from "node:test";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";

import type { ReservationReturn } from "@louez/api/contracts/reservations";

import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import messages from "@/messages/fr.json";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";

import { ReservationItemsCard, type ReservationItemsDisplay } from "./reservation-items-card";
import { ReservationLineReturns } from "./reservation-line-returns";

// A line's partial returns on the reservation's items card: what came back of
// it, each return with its units and its maintenance, an undone one struck
// through, and "Annuler le retour" only on a return that stands.

const returned = (
  entry: Partial<ReservationReturn> & Pick<ReservationReturn, "id" | "quantity">,
) => ({
  reservationItemId: "line-chairs",
  actionKey: `action_${entry.id}`,
  units: [],
  returnedAt: new Date("2030-06-02T08:00:00Z"),
  returnedByUserId: null,
  cancelledAt: null,
  cancelledByUserId: null,
  ...entry,
});

const reservation: ReservationItemsDisplay = {
  items: [
    {
      id: "line-chairs",
      productId: "chair",
      quantity: 5,
      unitPrice: "4",
      totalPrice: "20",
      productSnapshot: { name: "Chaise pliante" },
      returns: [
        returned({
          id: "ret-1",
          quantity: 3,
          units: [
            { productUnitId: "u1", identifier: "C-01", downtimeId: "dt-1" },
            { productUnitId: "u2", identifier: "C-02", downtimeId: null },
          ],
        }),
        returned({
          id: "ret-2",
          quantity: 1,
          returnedAt: new Date("2030-06-02T09:00:00Z"),
          cancelledAt: new Date("2030-06-02T09:30:00Z"),
        }),
      ],
    },
  ],
  subtotalAmount: "20",
  taxDisplayMode: null,
  depositAmount: "100",
};

const render = (canCancel: boolean) =>
  renderToStaticMarkup(
    <PublicEnvProvider
      config={publicEnvSchema.parse({
        NEXT_PUBLIC_APP_URL: "https://app.louez.io",
        NEXT_PUBLIC_APP_DOMAIN: "louez.io",
      })}
    >
      <NextIntlClientProvider locale="fr" timeZone="Europe/Paris" messages={messages}>
        <ReservationItemsCard
          reservation={reservation}
          startDate={new Date("2030-06-01T08:00:00Z")}
          endDate={new Date("2030-06-04T16:00:00Z")}
          storeTimezone="Europe/Paris"
          durationDays={3}
          durationHours={8}
          currency="EUR"
          rental={20}
          insuredProductIds={new Set()}
          renderLineReturns={(item) => (
            <ReservationLineReturns
              returns={item.returns ?? []}
              storeTimezone="Europe/Paris"
              onCancel={canCancel ? () => {} : undefined}
            />
          )}
        />
      </NextIntlClientProvider>
    </PublicEnvProvider>,
  ).replace(/\s|&nbsp;/g, " ");

test("the line counts what its standing returns gave back, an undone one aside", () => {
  const html = render(true);
  assert.match(html, /3 sur 5 rendu\(s\)/);
  assert.doesNotMatch(html, /4 sur 5/);
});

test("each return shows when, how many, its units and the one put into maintenance", () => {
  const html = render(true);
  assert.match(html, /3 rendu\(s\) le/);
  assert.match(html, /C-01/);
  assert.match(html, /C-02/);
  assert.equal(html.match(/>Maintenance</g)?.length, 1);
  // The undone one, struck through, with its cancellation.
  assert.match(html, /line-through[^>]*>1 rendu\(s\) le/);
  assert.match(html, /Annulé le/);
});

test("only a standing return can be cancelled, and only while the page allows it", () => {
  assert.equal(render(true).match(/Annuler le retour/g)?.length, 1);
  assert.doesNotMatch(render(false), /Annuler le retour/);
});

test("on a phone, a return wraps in its cell and stacks its cancel button under the details", () => {
  const html = render(true);
  // The card's line may not wrap: the returns' list lets its text wrap again.
  const title = messages.dashboard.reservations.partialReturn.returnsTitle;
  const list = html.match(
    new RegExp(`<ul class="[^"]*whitespace-normal[^"]*" aria-label="${title}">.*?</ul>`),
  )?.[0];
  assert.ok(list, "the line's returns");
  // Stacked at the start of the line on a phone, side by side from `sm` up. Only
  // the returns' rows: the card's own lines are list items too.
  const rows = list.match(/<li class="[^"]*"/g) ?? [];
  assert.equal(rows.length, 2);
  for (const row of rows) {
    assert.match(row, /\bflex-col items-start\b/);
    assert.match(row, /\bsm:flex-row sm:items-center sm:justify-between\b/);
  }
});

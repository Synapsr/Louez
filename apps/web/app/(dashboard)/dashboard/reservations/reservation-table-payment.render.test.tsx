import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { NextIntlClientProvider } from "next-intl";

import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import { StoreProvider } from "@/contexts/store-context";
import { mount, settle } from "@/lib/testing/dom";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import messages from "@/messages/en.json";

import { ReservationTablePayment } from "./reservation-table-payment";
import type { Reservation } from "./reservations-types";

// The list's payment column: where the rental's payment stands, then, once it
// is paid, the late fees the customer still owes.

const words = messages.dashboard.reservations.paymentBadge;

let unmount: (() => void) | null = null;
afterEach(() => {
  unmount?.();
  unmount = null;
});

const badgeOf = async (values: Partial<Reservation>) => {
  const reservation: Reservation = {
    id: "res_table_00000001",
    number: "2031-0042",
    status: "completed",
    startDate: new Date("2031-06-01T07:00:00Z"),
    endDate: new Date("2031-06-03T16:00:00Z"),
    subtotalAmount: "70.00",
    depositAmount: "0.00",
    totalAmount: "70.00",
    rentalPaid: "70.00",
    currency: "EUR",
    customer: null,
    items: [],
    payments: [],
    ...values,
  };
  const mounted = mount(
    <PublicEnvProvider
      config={publicEnvSchema.parse({
        NEXT_PUBLIC_APP_URL: "https://app.louez.test",
        NEXT_PUBLIC_APP_DOMAIN: "louez.test",
      })}
    >
      <NextIntlClientProvider locale="en" timeZone="Europe/Paris" messages={messages}>
        <StoreProvider storeId="store_table" currency="EUR" storeSlug="table" storeName="Table">
          <ReservationTablePayment reservation={reservation} />
        </StoreProvider>
      </NextIntlClientProvider>
    </PublicEnvProvider>,
  );
  unmount = mounted.unmount;
  await settle();
  const text = document.body.textContent;
  mounted.unmount();
  unmount = null;
  return text;
};

test("the late fees still owed show once the rental is paid, never before", async () => {
  assert.equal(await badgeOf({ lateFeeDue: "0.00" }), words.paid);
  assert.equal(await badgeOf({ lateFeeDue: "45.00" }), words.lateFeeToCollect);
  assert.equal(await badgeOf({ lateFeeDue: "45.00", rentalPaid: "20.00" }), words.partial);
  // Not read without access to the payments.
  assert.equal(await badgeOf({ lateFeeDue: null }), words.paid);
});

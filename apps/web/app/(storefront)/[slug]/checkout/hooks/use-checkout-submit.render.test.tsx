import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { afterEach, before, mock, test } from "node:test";
import { pathToFileURL } from "node:url";
import { act } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";

import type { StoreSettings } from "@louez/types";

import { PublicEnvProvider } from "@/components/shared/public-env-provider";
import type { CartItem } from "@/contexts/cart-context";
import {
  getRentalWindow,
  validateRentalDuration,
  validateRentalWindow,
} from "@/lib/reservations/validate-rental-window";
import { mount, settle } from "@/lib/testing/dom";
import { publicEnvSchema } from "@/lib/validators/validator.public-env";
import en from "@/messages/en.json";
import fr from "@/messages/fr.json";

import type { CreateReservationActionResult } from "../actions";
import type { DeliveryAddress } from "../checkout.types";
import { CHECKOUT_DEFAULT_VALUES } from "../validator.checkout";
import { useCheckoutServerErrorMessage } from "./use-checkout-server-error-message";

// A store rule the server refuses the booking for reaches the checkout's
// alert with its duration in words: the params the server sent go through
// the submission untouched, never as "1d" nor "3h".

let answer: CreateReservationActionResult = { error: "errors.generic" };
mock.module(new URL("../actions.ts", import.meta.url).href, {
  namedExports: { createReservation: async () => answer },
});
mock.module(pathToFileURL(createRequire(import.meta.url).resolve("posthog-js/react")).href, {
  namedExports: { usePostHog: () => ({ capture: () => {} }) },
});

let useCheckoutSubmit: typeof import("./use-checkout-submit").useCheckoutSubmit;
before(async () => {
  ({ useCheckoutSubmit } = await import("./use-checkout-submit"));
});

const HOUR = 60;
const DAY = 24 * HOUR;
const CATALOGS = { en, fr };
const NO_ADDRESS: DeliveryAddress = {
  address: "",
  city: "",
  postalCode: "",
  country: "FR",
  latitude: null,
  longitude: null,
};
const TENT: CartItem = {
  lineId: "line-tent",
  selectionSignature: "__default",
  productId: "tent0000000000000001",
  productName: "Tent",
  productImage: null,
  price: 30,
  deposit: 0,
  quantity: 1,
  maxQuantity: 3,
  pricingKind: "duration",
  startDate: "2030-06-10T08:00:00.000Z",
  endDate: "2030-06-13T08:00:00.000Z",
  pricingMode: "day",
};
const STORE: StoreSettings = {
  reservationMode: "request",
  advanceNoticeMinutes: 0,
  timezone: "Europe/Paris",
};
const booked = getRentalWindow([TENT]);

let unmount = () => {};
let queryClient: QueryClient | null = null;
afterEach(() => {
  unmount();
  unmount = () => {};
  // A refused submission stays in the client's cache until it goes.
  queryClient?.clear();
  queryClient = null;
});

/** What `createReservation` answers for a refusal of the reservation service. */
const refusedWith = (
  result: ReturnType<typeof validateRentalWindow>,
): CreateReservationActionResult => {
  assert.ok(!result.ok);
  return { error: result.error, ...(result.params ? { errorParams: result.params } : {}) };
};

const Checkout = ({
  onAdvanceNoticeRejected,
}: {
  onAdvanceNoticeRejected: (params: { advanceNoticeMinutes?: number }) => void;
}) => {
  const { submit, serverError } = useCheckoutSubmit({
    storeId: "store000000000000001",
    storeSlug: "shop",
    reservationMode: "request",
    isTestMode: false,
    locale: "en",
    items: [TENT],
    subtotal: 90,
    totals: {
      subtotalWithInsurance: 90,
      total: 90,
      isPartialPayment: false,
      amountDueNow: 0,
      remainingAmount: 90,
    },
    totalDeposit: 0,
    delivery: {
      outboundMethod: "store",
      outboundAddress: NO_ADDRESS,
      pickupLocationId: null,
      returnMethod: "store",
      returnAddress: NO_ADDRESS,
      returnLocationId: null,
    },
    isDeliveryEnabled: false,
    tulipInsuranceMode: "no_public",
    partnerPerk: false,
    blockedReason: null,
    checkoutFields: { profileFields: [], customerFields: [], customerLayout: [], lines: [] },
    hasDetailsStep: false,
    onAdvanceNoticeRejected,
    onCheckoutFieldIssues: () => {},
    onPartnerPerkUnavailable: () => {},
  });
  const message = useCheckoutServerErrorMessage(serverError);
  return (
    <>
      <button
        type="button"
        onClick={() =>
          void submit({
            ...CHECKOUT_DEFAULT_VALUES,
            email: "lea@example.test",
            firstName: "Léa",
            lastName: "Essai",
            phone: "+33612345678",
          })
        }
      >
        Book
      </button>
      <p role="alert">{message}</p>
    </>
  );
};

/** The checkout's alert, in `locale`, once the server refused the booking with `refusal`. */
const alertFor = async (
  locale: keyof typeof CATALOGS,
  refusal: CreateReservationActionResult,
  onAdvanceNoticeRejected: (params: { advanceNoticeMinutes?: number }) => void = () => {},
) => {
  answer = refusal;
  unmount();
  queryClient?.clear();
  queryClient = new QueryClient();
  ({ unmount } = mount(
    <PublicEnvProvider
      config={publicEnvSchema.parse({
        NEXT_PUBLIC_APP_URL: "https://app.louez.test",
        NEXT_PUBLIC_APP_DOMAIN: "louez.test",
      })}
    >
      <QueryClientProvider client={queryClient}>
        <NextIntlClientProvider locale={locale} timeZone="Europe/Paris" messages={CATALOGS[locale]}>
          <Checkout onAdvanceNoticeRejected={onAdvanceNoticeRejected} />
        </NextIntlClientProvider>
      </QueryClientProvider>
    </PublicEnvProvider>,
  ));
  const book = document.querySelector("button");
  assert.ok(book);
  act(() => book.click());
  await settle();
  return document.querySelector('[role="alert"]')?.textContent ?? "";
};

test("a duration the store refuses reaches the alert in words, in English and French", async () => {
  // Three days booked: the store asks for four at least, or one at most.
  const tooShort = refusedWith(
    validateRentalDuration({
      window: booked,
      settings: { ...STORE, minRentalMinutes: 4 * DAY },
      hasDurationProduct: true,
    }),
  );
  const tooLong = refusedWith(
    validateRentalDuration({
      window: booked,
      settings: { ...STORE, minRentalMinutes: HOUR, maxRentalMinutes: DAY },
      hasDurationProduct: true,
    }),
  );
  assert.deepEqual(tooShort.errorParams, { duration: "4d", durationMinutes: 4 * DAY });
  assert.deepEqual(tooLong.errorParams, { duration: "1d", durationMinutes: DAY });

  assert.equal(await alertFor("en", tooShort), "The rental duration must be at least 4 days");
  assert.equal(await alertFor("en", tooLong), "The rental duration cannot exceed 1 day");
  assert.equal(await alertFor("fr", tooShort), "La durée de location doit être d'au moins 4 jours");
  assert.equal(await alertFor("fr", tooLong), "La durée de location ne peut pas dépasser 1 jour");
});

test("an advance notice the store refuses reaches the alert in words, its minutes kept", async () => {
  // Booked an hour before the pickup of a store that wants three hours' notice.
  const tooLate = refusedWith(
    validateRentalWindow({
      window: booked,
      settings: { ...STORE, advanceNoticeMinutes: 3 * HOUR },
      now: new Date(booked.start.getTime() - HOUR * 60_000),
    }),
  );
  assert.equal(tooLate.errorParams?.duration, "3h");

  const rejected = mock.fn<(params: { advanceNoticeMinutes?: number }) => void>();
  assert.equal(
    await alertFor("en", tooLate, rejected),
    "Reservations must be made at least 3 hours in advance",
  );
  assert.equal(rejected.mock.calls[0]?.arguments[0].advanceNoticeMinutes, 3 * HOUR);
  assert.equal(
    await alertFor("fr", tooLate),
    "La réservation doit être effectuée au moins 3 heures à l'avance",
  );
});

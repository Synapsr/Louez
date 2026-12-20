import type { Locale } from "@/i18n/config";
import type { LimitStatus } from "@/lib/plan-limits";
import { createDemoPeriod, type DemoBooking } from "@/lib/landing-demos/fixtures";
import { createDemoReservationPages } from "@/lib/landing-demos/reservations";

import type { Reservation } from "./reservations-types";

/** The reservations list's dev states, in the menu's order (`DevStatesMenu`). */
export const RESERVATIONS_DEV_LABELS = {
  sample: "Sample reservations",
  limit: "Monthly limit reached",
  empty: "No reservation yet",
  noResults: "Filters find nothing",
  error: "Failed to load",
} as const;

export type ReservationsDevState = keyof typeof RESERVATIONS_DEV_LABELS;

export const RESERVATIONS_DEV_STATES = Object.keys(
  RESERVATIONS_DEV_LABELS,
) as ReservationsDevState[];

/** The landing demo's reservations, with their photos, for the states that show a list. */
export const reservationsDevSample = (locale: Locale): Reservation[] => {
  const period = createDemoPeriod();
  const booking: DemoBooking = {
    productIndex: 0,
    quantity: 2,
    selected: {},
    unitPrice: 20,
    period,
  };
  const { rows, calendar } = createDemoReservationPages(period, booking, locale);
  // The calendar's rows carry the products' photos, for the thumbnails.
  return rows.map((row, index) => ({
    ...row,
    items: row.items.map((item) => ({
      ...item,
      product: item.product && {
        ...item.product,
        images: calendar[index].items.find((entry) => entry.id === item.id)?.product?.images,
      },
    })),
  }));
};

/** A free plan past its monthly reservations: the rows after the limit go blurred. */
export const RESERVATIONS_DEV_LIMIT: LimitStatus = {
  current: 24,
  limit: 10,
  isAtLimit: true,
  isOverLimit: true,
  remaining: 0,
  percentUsed: 100,
};

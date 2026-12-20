"use client";

import { useCallback, useEffect, useRef } from "react";

import { usePostHog } from "posthog-js/react";

import { useStore } from "@/contexts/store-context";
import {
  dashboardReservationAnalyticsBaseProperties,
  productAnalyticsEvents,
} from "@/lib/product-analytics/analytics-events";

/** The quick durations under the dates (new-reservation-form.tsx). */
export type ReservationQuickDuration = "half_day" | "one_day" | "two_days" | "one_week";

/** The new reservation's folded sections. */
export type ReservationFormSectionId = "delivery" | "notes" | "partner";

interface ReservationFormAnalyticsOptions {
  /** Where the creation was opened from, as `dashboard_reservation_creation_started` says it. */
  source: string;
  /** Something is filled: leaving then is an abandonment. */
  isDirty: () => boolean;
}

/**
 * The new reservation form's PostHog events, on the store's group
 * (docs/analytics/reservation-form.md). Codes, counts and seconds only: never
 * a customer, a product name or an amount. `reservation_form_viewed` goes when
 * the form shows; `reservation_form_abandoned` when it is left with something
 * filled (the page closed, or another page opened) and never after a creation.
 * How quantities were changed is counted, not sent per click: typed (a figure
 * entered) or stepped (− and +), in the submitted and abandoned events.
 */
export const useReservationFormAnalytics = ({
  source,
  isDirty,
}: ReservationFormAnalyticsOptions) => {
  const posthog = usePostHog();
  const { storeId } = useStore();
  const startedAt = useRef(Date.now());
  const openedSections = useRef(new Set<ReservationFormSectionId>());
  const quickDurations = useRef<ReservationQuickDuration[]>([]);
  const quantities = useRef({ typed: 0, stepped: 0 });
  const customerMode = useRef<"existing" | "new" | null>(null);
  const settled = useRef(false);
  const isDirtyRef = useRef(isDirty);
  isDirtyRef.current = isDirty;

  const capture = useCallback(
    (event: string, properties: Record<string, unknown>, beacon = false) => {
      posthog?.capture(
        event,
        {
          ...dashboardReservationAnalyticsBaseProperties,
          store_id: storeId,
          $groups: { store: storeId },
          source,
          ...properties,
        },
        // The page is going away: the request must outlive it.
        beacon ? { transport: "sendBeacon" } : undefined,
      );
    },
    [posthog, source, storeId],
  );

  const seconds = () => Math.round((Date.now() - startedAt.current) / 1000);
  const progress = () => ({
    seconds: seconds(),
    customer_mode: customerMode.current,
    quick_durations: [...quickDurations.current],
    sections_opened: [...openedSections.current],
    quantity_typed: quantities.current.typed,
    quantity_stepped: quantities.current.stepped,
  });

  useEffect(() => {
    capture(productAnalyticsEvents.reservationFormViewed, {});
    startedAt.current = Date.now();
    settled.current = false;

    const abandon = () => {
      if (settled.current || !isDirtyRef.current()) return;
      settled.current = true;
      capture(productAnalyticsEvents.reservationFormAbandoned, progress(), true);
    };
    window.addEventListener("pagehide", abandon);
    return () => {
      window.removeEventListener("pagehide", abandon);
      // Another page of the app opened (a link, the breadcrumb).
      abandon();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- progress reads refs
  }, [capture]);

  return {
    quickDurationUsed: useCallback(
      (chip: ReservationQuickDuration) => {
        quickDurations.current.push(chip);
        capture(productAnalyticsEvents.reservationFormQuickDurationUsed, { chip });
      },
      [capture],
    ),
    customerModeChosen: useCallback(
      (mode: "existing" | "new") => {
        if (customerMode.current === mode) return;
        customerMode.current = mode;
        capture(productAnalyticsEvents.reservationFormCustomerMode, { mode });
      },
      [capture],
    ),
    sectionOpened: useCallback(
      (section: ReservationFormSectionId) => {
        openedSections.current.add(section);
        capture(productAnalyticsEvents.reservationFormSectionOpened, { section });
      },
      [capture],
    ),
    /**
     * The Tulip insurance changed: one product (`product_on`, `product_off`)
     * or all of them (`all_on`, `all_off`); `insured` and `insurable` count
     * the products after the change.
     */
    insuranceChanged: useCallback(
      (
        action: "product_on" | "product_off" | "all_on" | "all_off",
        insured: number,
        insurable: number,
      ) => {
        capture(productAnalyticsEvents.reservationFormInsuranceChanged, {
          action,
          insured,
          insurable,
        });
      },
      [capture],
    ),
    /** A line's quantity changed: ±1 reads as stepped, any other jump as typed. */
    quantityChanged: useCallback((delta: number) => {
      if (delta === 0) return;
      if (Math.abs(delta) === 1) quantities.current.stepped += 1;
      else quantities.current.typed += 1;
    }, []),
    /** The reservation (or the quote) is created: the page is left for the list. */
    submitted: useCallback(
      (intent: "reservation" | "quote", lines: number, newCustomer: boolean) => {
        settled.current = true;
        capture(productAnalyticsEvents.reservationFormSubmitted, {
          intent,
          lines,
          new_customer: newCustomer,
          ...progress(),
        });
      },
      // eslint-disable-next-line react-hooks/exhaustive-deps -- progress reads refs
      [capture],
    ),
  };
};

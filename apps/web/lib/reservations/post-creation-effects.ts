import { after } from "next/server";

import type { stores } from "@louez/db";

import { notifyNewReservation } from "@/lib/discord/platform-notifications";
import { log } from "@/lib/evlog";
import { markReservationForCalendarSync } from "@/lib/integrations/calendar/sync";
import { dispatchCustomerNotification } from "@/lib/notifications/customer-dispatcher";
import { dispatchNotification } from "@/lib/notifications/dispatcher";
import {
  captureProductServerEvent,
  toAnalyticsAmountCents,
} from "@/lib/product-analytics/analytics";
import { productAnalyticsEvents } from "@/lib/product-analytics/analytics-events";
import { reservationChannelAnalyticsProperties, type SalesChannel } from "@/lib/util.sales-channel";

import { reservationCurrency } from "./payment-billing-facts";
import type { ReservationSource } from "./reservation.types";
import type { ResolvedDelivery } from "./resolve-delivery";
import type { ReservationTotals } from "@louez/api/services/price-cart";
import { canTakeOnlinePayments } from "@louez/payments/collector";

type StoreRow = typeof stores.$inferSelect;

export interface CreatedReservationSummary {
  id: string;
  number: string;
  startDate: Date;
  endDate: Date;
  customerNotes: string | null;
  /**
   * The currency written on the reservation: frozen when it was created, so a
   * pending checkout that is resumed keeps the one it was first booked in. Its
   * messages state it, whatever the store's is when they go out.
   */
  currency: string | null;
}

export interface CreatedReservationCustomer {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string | null;
}

export interface PostCreationEffectsInput {
  store: StoreRow;
  reservation: CreatedReservationSummary & {
    lineCount: number;
    totalQuantity: number;
    source: ReservationSource;
    salesChannel: SalesChannel | null;
  };
  customer: CreatedReservationCustomer;
  totals: ReservationTotals;
  delivery: ResolvedDelivery;
  insurance: { amount: number; optIn: boolean };
  promoCodeUsed: boolean;
  /**
   * A test reservation (lib/test-reservations): its own analytics event, attributed
   * to the owner who made it, the platform's Discord ping tagged `[TEST]`, and no
   * funnel event or calendar sync.
   */
  test?: { ownerUserId: string; reservationMode: "payment" | "request" } | null;
}

/** What the funnel event of a new reservation is built from. */
export type ReservationCreatedEventInput = Omit<PostCreationEffectsInput, "customer"> & {
  customerId: string;
};

const describeError = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/**
 * Run a side effect after the response when a request scope exists (server
 * action, route handler), otherwise inline. Failures are logged, never thrown.
 */
export const runAfterResponse = (task: () => Promise<void>): void => {
  const guarded = () =>
    task().catch((error: unknown) => {
      log.error("reservation", `deferred effect failed: ${describeError(error)}`);
    });
  try {
    after(guarded);
  } catch {
    void guarded();
  }
};

/**
 * The funnel event of a new reservation, deferred past the response. A
 * marketplace Booking API hold sends it alone: the rest of its creation is
 * silent. It carries no personal data, only ids, amounts and flags.
 */
export const captureReservationCreated = ({
  store,
  reservation,
  customerId,
  totals,
  delivery,
  insurance,
  promoCodeUsed,
}: ReservationCreatedEventInput): void => {
  const fromBookingApi = reservation.source === "marketplace";

  runAfterResponse(() =>
    captureProductServerEvent({
      distinctId: customerId,
      event: productAnalyticsEvents.checkoutReservationCreated,
      properties: {
        feature: "checkout",
        surface: fromBookingApi ? "marketplace" : "storefront",
        store_id: store.id,
        // The store owner's person: the customer's event counts on the loueur too.
        merchant_distinct_id: store.userId,
        reservation_id: reservation.id,
        customer_id: customerId,
        source: fromBookingApi ? "marketplace_booking_api" : "storefront_checkout",
        ...reservationChannelAnalyticsProperties(reservation),
        reservation_status: "pending",
        reservation_mode: store.settings?.reservationMode ?? null,
        catalog_line_count: reservation.lineCount,
        total_quantity: reservation.totalQuantity,
        has_delivery: delivery.hasAnyDelivery,
        has_outbound_delivery: delivery.hasOutboundDelivery,
        has_return_delivery: delivery.hasReturnDelivery,
        has_tulip_insurance: insurance.amount > 0,
        tulip_insurance_opt_in: insurance.optIn,
        promo_code_used: promoCodeUsed,
        payment_ready: canTakeOnlinePayments(store),
        subtotal_amount_cents: toAnalyticsAmountCents(totals.subtotal),
        discount_amount_cents: toAnalyticsAmountCents(totals.discount),
        delivery_fee_cents: toAnalyticsAmountCents(totals.deliveryFee),
        deposit_amount_cents: toAnalyticsAmountCents(totals.deposit),
        total_amount_cents: toAnalyticsAmountCents(totals.total),
        currency: reservationCurrency(reservation.currency, store.settings),
      },
    }),
  );
};

/**
 * What happens once the reservation row exists, whatever the mode: the
 * funnel event (deferred past the response), the calendar sync and the
 * platform's internal Discord ping. A test reservation gets its own event and
 * the ping, tagged.
 */
export const runPostCreationEffects = async ({
  customer,
  test,
  ...created
}: PostCreationEffectsInput): Promise<void> => {
  const { store, reservation, totals } = created;
  const currency = reservationCurrency(reservation.currency, store.settings);
  const notifyPlatform = (isTest: boolean) =>
    notifyNewReservation(
      { id: store.id, name: store.name, slug: store.slug },
      {
        id: reservation.id,
        number: reservation.number,
        totalAmount: totals.total,
        currency,
        isTest,
      },
    ).catch(() => {});

  if (test) {
    runAfterResponse(() =>
      captureProductServerEvent({
        distinctId: test.ownerUserId,
        event: productAnalyticsEvents.testReservationCompleted,
        properties: {
          feature: "test_reservation",
          surface: "storefront",
          store_id: store.id,
          reservation_mode: test.reservationMode,
        },
      }),
    );
    notifyPlatform(true);
    return;
  }

  captureReservationCreated({ ...created, customerId: customer.id });

  try {
    await markReservationForCalendarSync(store.id, reservation.id);
  } catch (error) {
    log.error({
      calendar: {
        event: "reservation_sync_enqueue_failed",
        storeId: store.id,
        reservationId: reservation.id,
        error: describeError(error),
      },
    });
  }

  notifyPlatform(false);
};

/**
 * "Request received" notifications: customer (email/SMS) and the owner's
 * channels (email, SMS, push, Discord). Only meaningful when the reservation
 * IS a request the owner must review, that is in request mode. In payment mode the webhook notifies on
 * payment instead, so an abandoned Stripe session no longer emails anyone.
 */
export const notifyRequestReceived = async ({
  store,
  reservation,
  customer,
  totals,
}: {
  store: StoreRow;
  reservation: CreatedReservationSummary;
  customer: CreatedReservationCustomer;
  totals: ReservationTotals;
}): Promise<void> => {
  const reservationSummary = {
    id: reservation.id,
    number: reservation.number,
    startDate: reservation.startDate,
    endDate: reservation.endDate,
    totalAmount: totals.total,
    currency: reservation.currency,
  };

  dispatchCustomerNotification("customer_request_received", {
    store: {
      id: store.id,
      name: store.name,
      email: store.email,
      logoUrl: store.logoUrl,
      darkLogoUrl: store.darkLogoUrl,
      address: store.address,
      phone: store.phone,
      theme: store.theme,
      settings: store.settings,
      emailSettings: store.emailSettings,
      customerNotificationSettings: store.customerNotificationSettings,
    },
    customer: {
      id: customer.id,
      firstName: customer.firstName,
      lastName: customer.lastName,
      email: customer.email,
      phone: customer.phone,
    },
    reservation: {
      ...reservationSummary,
      subtotalAmount: totals.subtotal,
      depositAmount: totals.deposit,
      taxRate: totals.taxRate,
      subtotalExclTax: totals.subtotalExclTax,
      taxAmount: totals.taxAmount,
    },
  }).catch((error: unknown) => {
    log.error("reservation", `customer request notification failed: ${describeError(error)}`);
  });

  dispatchNotification("reservation_new", {
    actor: "customer",
    store: {
      id: store.id,
      name: store.name,
      email: store.email,
      discordWebhookUrl: store.discordWebhookUrl,
      ownerPhone: store.ownerPhone,
      notificationSettings: store.notificationSettings,
      settings: store.settings,
    },
    reservation: { ...reservationSummary, customerNotes: reservation.customerNotes },
    customer: {
      firstName: customer.firstName,
      lastName: customer.lastName,
      email: customer.email,
      phone: customer.phone,
    },
  }).catch((error: unknown) => {
    log.error("reservation", `new reservation notification failed: ${describeError(error)}`);
  });
};

import type { stores } from "@louez/db";

import type { Transport } from "../platform/actor";
import {
  analyticsEventIdentity,
  type ApiEffect,
  type ApiEffectPayloads,
  type EffectReservationDetails,
  type EffectStore,
} from "../platform/effects";

/**
 * The outbox rows of a reservation status change: what the customer's
 * messages, the store's and the platform's notifications and the analytics
 * event say, and to whom. Built from the snapshot the change read once under
 * its locks, the same one its preview and its confirmation show, so what an
 * agent confirmed is what goes out.
 *
 * Ordering keys: `reservation:<id>:customer:<channel>`, `…:store:<channel>`
 * and `…:platform:<channel>`; rows of one key go out in order. A new status
 * supersedes only the unsent customer messages it makes false
 * (`SUPERSEDED_CUSTOMER_MESSAGES`); store and platform notifications are
 * records of each change, and all go out, in order.
 */

type Status = ApiEffectPayloads["reservation.statusAnalytics"]["to"];
type StoreRow = typeof stores.$inferSelect;

/** What a status change read once, under its locks. */
export interface StatusChangeSnapshot {
  reservation: {
    id: string;
    number: string;
    startDate: Date;
    endDate: Date;
    totalAmount: string;
    subtotalAmount: string;
    depositAmount: string;
    taxRate: string | null;
    subtotalExclTax: string | null;
    taxAmount: string | null;
    locale: string | null;
    /** Null for a reservation made before it had its own currency. */
    currency: string | null;
    details: EffectReservationDetails;
  };
  customer: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    phone: string | null;
  } | null;
  store: EffectStore & { userId: string; settings: StoreRow["settings"] };
  items: Array<{ name: string; quantity: number; unitPrice: string; totalPrice: string }>;
}

type CustomerNotification = ApiEffectPayloads["reservation.customerMessage"]["notification"];

/** The message a status change sends the customer, as its preview names it. */
export type CustomerStatusMessage =
  | "request_accepted"
  | "request_rejected"
  | "reservation_cancelled";

/** The customer notification event of each message, as the store's settings name it. */
export const CUSTOMER_STATUS_NOTIFICATION: Record<CustomerStatusMessage, CustomerNotification> = {
  request_accepted: "customer_request_accepted",
  request_rejected: "customer_request_rejected",
  reservation_cancelled: "customer_reservation_cancelled",
};

/**
 * The unsent customer messages of an earlier change that a new status makes
 * false, and so supersedes. Any other change supersedes nothing: a pick-up
 * or a return leaves an acceptance email (and its contract link) to go out.
 *
 * | New status | Supersedes the unsent       | Why                                  |
 * | ---------- | --------------------------- | ------------------------------------ |
 * | cancelled  | acceptance (request, quote) | the booking it confirms is cancelled |
 * | rejected   | acceptance                  | the request was refused after all    |
 */
export const SUPERSEDED_CUSTOMER_MESSAGES: Partial<
  Record<Status, readonly CustomerNotification[]>
> = {
  cancelled: ["customer_request_accepted"],
  rejected: ["customer_request_accepted"],
};

/** The ordering key prefix of a reservation's customer messages. */
export const customerMessageKeyPrefix = (reservationId: string) =>
  `reservation:${reservationId}:customer:`;

const STORE_EVENT: Partial<
  Record<Status, ApiEffectPayloads["reservation.storeNotification"]["event"]>
> = {
  confirmed: "reservation_confirmed",
  rejected: "reservation_rejected",
  ongoing: "reservation_picked_up",
  completed: "reservation_completed",
  cancelled: "reservation_cancelled",
};

const PLATFORM_KIND: Partial<
  Record<Status, ApiEffectPayloads["reservation.platformNotification"]["kind"]>
> = {
  confirmed: "confirmed",
  rejected: "rejected",
  ongoing: "picked_up",
  completed: "completed",
  cancelled: "cancelled",
};

/**
 * The store's channels of its own notifications. No email: the owner gets one
 * only for a confirmation or cancellation the customer made (admin-email.ts),
 * and a status change through the API is the store's own.
 */
const STORE_CHANNELS = ["sms", "push", "discord"] as const;
const PLATFORM_CHANNELS = ["discord", "fromhello"] as const;

export function buildStatusChangeEffects(
  snapshot: StatusChangeSnapshot,
  params: {
    from: Status;
    to: Status;
    transport: Transport;
    rejectionReason: string | null;
    warningCount: number;
    /**
     * The customer messages the preview names, one per channel: those it
     * announced, and those it said cannot go (given up at once by their sender).
     */
    messages: ReadonlyArray<{ message: CustomerStatusMessage; channel: "email" | "sms" }>;
  },
): ApiEffect[] {
  const { reservation, customer, store } = snapshot;
  const { from, to } = params;
  const reservationId = reservation.id;
  const dates = {
    startDate: reservation.startDate.toISOString(),
    endDate: reservation.endDate.toISOString(),
  };
  const effects: ApiEffect[] = [];

  if (customer) {
    for (const { message, channel } of params.messages) {
      effects.push({
        type: "reservation.customerMessage",
        orderingKey: `${customerMessageKeyPrefix(reservationId)}${channel}`,
        reservationId,
        customerId: customer.id,
        payload: {
          channel,
          notification: CUSTOMER_STATUS_NOTIFICATION[message],
          store: {
            id: store.id,
            name: store.name,
            slug: store.slug,
            email: store.email,
            phone: store.phone,
            address: store.address,
            logoUrl: store.logoUrl,
            darkLogoUrl: store.darkLogoUrl,
            theme: store.theme,
            settings: store.settings,
            emailSettings: store.emailSettings,
            customerNotificationSettings: store.customerNotificationSettings,
            hasTerms: store.hasTerms,
          },
          customer,
          reservation: {
            id: reservationId,
            number: reservation.number,
            ...dates,
            totalAmount: reservation.totalAmount,
            subtotalAmount: reservation.subtotalAmount,
            depositAmount: reservation.depositAmount,
            taxRate: reservation.taxRate,
            subtotalExclTax: reservation.subtotalExclTax,
            taxAmount: reservation.taxAmount,
            locale: reservation.locale,
            currency: reservation.currency,
            ...reservation.details,
          },
          items: snapshot.items,
          rejectionReason: to === "rejected" ? params.rejectionReason : null,
        },
      });
    }
  }

  const event = STORE_EVENT[to];
  if (event && customer) {
    for (const channel of STORE_CHANNELS) {
      effects.push({
        type: "reservation.storeNotification",
        orderingKey: `reservation:${reservationId}:store:${channel}`,
        reservationId,
        customerId: customer.id,
        payload: {
          channel,
          event,
          actor: "store",
          storeId: store.id,
          reservation: {
            id: reservationId,
            number: reservation.number,
            ...dates,
            totalAmount: reservation.totalAmount,
            currency: reservation.currency,
          },
          customer: {
            firstName: customer.firstName,
            lastName: customer.lastName,
            email: customer.email,
            phone: customer.phone,
          },
        },
      });
    }
  }

  const kind = PLATFORM_KIND[to];
  if (kind) {
    for (const channel of PLATFORM_CHANNELS) {
      effects.push({
        type: "reservation.platformNotification",
        orderingKey: `reservation:${reservationId}:platform:${channel}`,
        reservationId,
        payload: {
          channel,
          kind,
          store: { id: store.id, name: store.name, slug: store.slug },
          number: reservation.number,
          totalAmount: reservation.totalAmount,
          currency: reservation.currency ?? store.settings?.currency ?? null,
        },
      });
    }
  }

  effects.push({
    type: "reservation.statusAnalytics",
    reservationId,
    payload: {
      ...analyticsEventIdentity(new Date()),
      ownerUserId: store.userId,
      storeId: store.id,
      reservationId,
      from,
      to,
      transport: params.transport,
      warningCount: params.warningCount,
    },
  });
  return effects;
}

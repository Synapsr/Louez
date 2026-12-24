"use client";

import { posthog } from "@/lib/posthog-client";
import {
  productAnalyticsEvents,
  reservationManagementAnalyticsBaseProperties,
  type ReservationAnalyticsAction,
} from "@/lib/product-analytics/analytics-events";
import {
  resolveReservationAnalyticsSource,
  type ReservationAnalyticsSource,
} from "@/lib/product-analytics/reservation-analytics";

interface ReservationAnalyticsProperties {
  reservationId: string;
  reservationStatus?: string | null;
  source?: ReservationAnalyticsSource;
  properties?: Record<string, string | number | boolean | null | undefined>;
}

interface ReservationActionAnalyticsProperties extends ReservationAnalyticsProperties {
  action: ReservationAnalyticsAction;
}

interface ReservationActionEndProperties extends ReservationActionAnalyticsProperties {
  /** What `captureReservationActionStarted` returned: the event then carries `duration_ms`. */
  startedAt?: number;
}

interface ReservationActionFailedProperties extends ReservationActionEndProperties {
  /**
   * What failed: its `error_code` is the server's error key, or `exception:<code or
   * name>` (`reservationActionErrorCode`). `errorCode` names a failure of the browser
   * itself instead (`popup_blocked`, `clipboard_failed`).
   */
  error?: unknown;
  errorCode?: string;
}

interface ReservationQuickActionsViewedProperties extends ReservationAnalyticsProperties {
  visibleActions: ReservationAnalyticsAction[];
}

interface StripeRefundRequestedProperties extends ReservationAnalyticsProperties {
  /**
   * The refund's state (`succeeded`, `pending`, `failed`), `refused_balance` when refused
   * past the store's Stripe balance, or the refusal's code.
   */
  outcome: string;
  /** The whole refundable remainder, or part of it. */
  scope: "full" | "partial";
  reason: "requested_by_customer" | "duplicate";
}

/** What a person did about a refund blocked past the Stripe balance, once per dialog opening. */
export type StripeRefundBalanceBlockedOutcome =
  | "partial_refund"
  | "account_migration_opened"
  | "closed";

interface StripeRefundBalanceBlockedProperties extends ReservationAnalyticsProperties {
  /** The payment's currency, upper case. */
  currency: string;
  /** The amount blocked and the balance it was past, the first time it was blocked (minor units). */
  requestedMinor: number;
  availableMinor: number;
  outcome: StripeRefundBalanceBlockedOutcome;
}

interface ReservationQuickActionClickedProperties extends ReservationActionAnalyticsProperties {
  slot: "primary" | "secondary";
}

const getBrowserReservationSource = (): ReservationAnalyticsSource => {
  if (typeof window === "undefined") return "unknown";

  const explicitSource = new URLSearchParams(window.location.search).get("source");
  let referrerPathname: string | null = null;

  if (document.referrer) {
    try {
      referrerPathname = new URL(document.referrer).pathname;
    } catch {
      referrerPathname = null;
    }
  }

  return resolveReservationAnalyticsSource({ explicitSource, referrerPathname });
};

const getCommonProperties = ({
  reservationId,
  reservationStatus,
  source,
  properties,
}: ReservationAnalyticsProperties) => ({
  ...reservationManagementAnalyticsBaseProperties,
  reservation_id: reservationId,
  reservation_status: reservationStatus ?? null,
  source: source ?? getBrowserReservationSource(),
  ...properties,
});

/**
 * The failure of a reservation action as product analytics counts it: the server's
 * error key (`errors.stripe.authorizationFailed`), or `exception:` and the error's code
 * (`FORBIDDEN`, `INTERNAL_SERVER_ERROR`) or name (`TypeError` for a lost connection).
 * Never the message of an error that is not a key: it may name a person.
 */
export const reservationActionErrorCode = (error: unknown): string => {
  if (error instanceof Error) {
    if (error.message.startsWith("errors.")) return error.message;
    const code = (error as { code?: unknown }).code;
    return `exception:${typeof code === "string" && code ? code : error.name}`;
  }
  return "exception:unknown";
};

const now = () => (typeof performance === "undefined" ? Date.now() : performance.now());

const durationSince = (startedAt: number | undefined) =>
  startedAt === undefined ? {} : { duration_ms: Math.round(now() - startedAt) };

/** Installed app (`standalone`) or browser tab: popups and downloads differ on iOS. */
const getDisplayMode = (): "standalone" | "browser" | "unknown" => {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return "unknown";
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    (window.navigator as { standalone?: boolean }).standalone === true;
  return standalone ? "standalone" : "browser";
};

export const captureReservationViewed = (properties: ReservationAnalyticsProperties) => {
  posthog.capture(productAnalyticsEvents.reservationViewed, getCommonProperties(properties));
};

/** Returns when the action started, for the `startedAt` of the event that ends it. */
export const captureReservationActionStarted = ({
  action,
  ...properties
}: ReservationActionAnalyticsProperties): number => {
  posthog.capture(productAnalyticsEvents.reservationActionStarted, {
    ...getCommonProperties(properties),
    action,
  });
  return now();
};

export const captureReservationActionSucceeded = ({
  action,
  startedAt,
  ...properties
}: ReservationActionEndProperties) => {
  posthog.capture(productAnalyticsEvents.reservationActionSucceeded, {
    ...getCommonProperties(properties),
    ...durationSince(startedAt),
    action,
  });
};

export const captureReservationActionFailed = ({
  action,
  startedAt,
  error,
  errorCode,
  ...properties
}: ReservationActionFailedProperties) => {
  const code = errorCode ?? (error === undefined ? undefined : reservationActionErrorCode(error));
  posthog.capture(productAnalyticsEvents.reservationActionFailed, {
    ...getCommonProperties(properties),
    ...durationSince(startedAt),
    ...(code === undefined ? {} : { error_code: code }),
    display_mode: getDisplayMode(),
    action,
  });
};

export const captureReservationQuickActionsViewed = ({
  visibleActions,
  ...properties
}: ReservationQuickActionsViewedProperties) => {
  posthog.capture(productAnalyticsEvents.reservationQuickActionsViewed, {
    ...getCommonProperties(properties),
    entry_point: "mobile_quick_actions",
    visible_actions: visibleActions,
    action_count: visibleActions.length,
  });
};

export const captureReservationQuickActionClicked = ({
  action,
  slot,
  ...properties
}: ReservationQuickActionClickedProperties) => {
  posthog.capture(productAnalyticsEvents.reservationQuickActionClicked, {
    ...getCommonProperties(properties),
    entry_point: "mobile_quick_actions",
    action,
    slot,
  });
};

/** A refund of an online payment sent from the payment history: its outcome, no amount, no person. */
export const captureStripeRefundRequested = ({
  outcome,
  scope,
  reason,
  ...properties
}: StripeRefundRequestedProperties) => {
  posthog.capture(productAnalyticsEvents.stripeRefundRequested, {
    ...getCommonProperties(properties),
    outcome,
    refund_scope: scope,
    refund_reason: reason,
  });
};

/**
 * A refund dialog that blocked an amount past the Stripe balance of an account whose
 * negative balance the platform would advance: one per opening, once it is gone, with the
 * balance available instead (`partial_refund`), the move to the store's own Stripe account
 * (`account_migration_opened`) or neither (`closed`). Amounts, never a person.
 */
export const captureStripeRefundBalanceBlocked = ({
  currency,
  requestedMinor,
  availableMinor,
  outcome,
  ...properties
}: StripeRefundBalanceBlockedProperties) => {
  posthog.capture(productAnalyticsEvents.stripeRefundBalanceBlocked, {
    ...getCommonProperties(properties),
    currency,
    requested_minor: requestedMinor,
    available_minor: availableMinor,
    outcome,
  });
};

"use client";

import { useCallback, useState } from "react";

import { useMutation } from "@tanstack/react-query";
import { usePostHog } from "posthog-js/react";

import type { LegMethod } from "@louez/types";
import type { CheckoutFieldIssue } from "@louez/validations";

import { useAnalytics } from "@/contexts/analytics-context";
import type { Locale } from "@/i18n/config";
import { useStorefrontUrl } from "@/hooks/use-storefront-url";
import {
  checkoutAnalyticsBaseProperties,
  productAnalyticsEvents,
} from "@/lib/product-analytics/analytics-events";

import { createReservation } from "../actions";
import type {
  CheckoutBlockedReason,
  CheckoutFieldsPlan,
  CheckoutFormValues,
  CheckoutSubmitError,
  DeliveryAddress,
  ReservationMode,
  TulipInsuranceMode,
} from "../checkout.types";
import type { CheckoutTotals } from "../util.checkout-totals";
import { getStepForErrorKey, sanitizeTranslationParams } from "../util.checkout-steps";
import { buildReservationPayload } from "../util.reservation-payload";
import type { CartItem } from "@/contexts/cart-context";
import { testPaymentPath } from "@/lib/test-reservations/checkout";
import {
  readPendingCheckout,
  writePendingCheckout,
} from "@/lib/storefront/util.pending-checkout-storage";

const ADVANCE_NOTICE_ERROR = "errors.advanceNoticeViolation";
const PARTNER_PERK_UNAVAILABLE_ERROR = "errors.partnerPerkUnavailable";

interface CheckoutDeliverySelection {
  outboundMethod: LegMethod;
  outboundAddress: DeliveryAddress;
  pickupLocationId: string | null;
  returnMethod: LegMethod;
  returnAddress: DeliveryAddress;
  returnLocationId: string | null;
}

interface UseCheckoutSubmitParams {
  storeId: string;
  storeSlug: string;
  reservationMode: ReservationMode;
  /**
   * A test checkout (lib/test-reservations): no completion event, its failures say
   * so, the store's stats skip it.
   */
  isTestMode: boolean;
  locale: Locale;
  items: CartItem[];
  subtotal: number;
  totals: CheckoutTotals;
  totalDeposit: number;
  delivery: CheckoutDeliverySelection;
  isDeliveryEnabled: boolean;
  tulipInsuranceMode: TulipInsuranceMode;
  promoCode?: string;
  /** A partner's code the customer typed and the store recognised. */
  partnerCode?: string;
  /** The customer kept the partner's perk the checkout showed; the server applies it. */
  partnerPerk: boolean;
  advisorConversationId?: string;
  blockedReason: CheckoutBlockedReason | null;
  /** Custom fields asked for the buyer's type; lines in the order of `items`. */
  checkoutFields: CheckoutFieldsPlan;
  /** The checkout has its "Détails de la location" step, where item-detail errors point. */
  hasDetailsStep: boolean;
  onAdvanceNoticeRejected: (params: {
    advanceNoticeMinutes?: number;
    minimumStartTime?: string;
  }) => void;
  /** The server refused custom field values: every issue, to mark the exact fields. */
  onCheckoutFieldIssues: (issues: CheckoutFieldIssue[]) => void;
  /**
   * The server refused the partner's perk, which can no longer be used: the
   * checkout drops it, so the customer sees the total without it and books again.
   */
  onPartnerPerkUnavailable: () => void;
}

class SubmitError extends Error {
  readonly params: Record<string, string | number>;
  readonly fieldIssues: CheckoutFieldIssue[];

  constructor(
    message: string,
    params: Record<string, string | number> = {},
    fieldIssues: CheckoutFieldIssue[] = [],
  ) {
    super(message);
    this.name = "CheckoutSubmitError";
    this.params = params;
    this.fieldIssues = fieldIssues;
  }
}

/**
 * Keeps the checkout pending until navigation. The destination page clears
 * the cart after a request or verified payment. A checkout sent to Stripe
 * leaves its reservation id in the browser: a second submission after the
 * customer backed out resumes that reservation instead of creating another.
 */
export const useCheckoutSubmit = ({
  storeId,
  storeSlug,
  reservationMode,
  isTestMode,
  locale,
  items,
  subtotal,
  totals,
  totalDeposit,
  delivery,
  isDeliveryEnabled,
  tulipInsuranceMode,
  promoCode,
  partnerCode,
  partnerPerk,
  advisorConversationId,
  blockedReason,
  checkoutFields,
  hasDetailsStep,
  onAdvanceNoticeRejected,
  onCheckoutFieldIssues,
  onPartnerPerkUnavailable,
}: UseCheckoutSubmitParams) => {
  const posthog = usePostHog();
  const { trackEvent } = useAnalytics();
  const { getUrl } = useStorefrontUrl(storeSlug);
  const [serverError, setServerError] = useState<CheckoutSubmitError | null>(null);
  const [isRedirecting, setIsRedirecting] = useState(false);

  const mutation = useMutation({
    mutationFn: async (values: CheckoutFormValues) => {
      if (items.length === 0) {
        throw new SubmitError("emptyCart");
      }
      if (blockedReason) {
        throw new SubmitError(
          blockedReason === "advisorRequired"
            ? "errors.advisorValidationRequired"
            : "lineNeedsUpdate",
        );
      }

      const payload = buildReservationPayload({
        storeId,
        locale,
        values,
        items,
        subtotalAmount: totals.subtotalWithInsurance,
        depositAmount: totalDeposit,
        totalAmount: totals.total,
        outboundMethod: delivery.outboundMethod,
        outboundAddress: delivery.outboundAddress,
        pickupLocationId: delivery.pickupLocationId,
        returnMethod: delivery.returnMethod,
        returnAddress: delivery.returnAddress,
        returnLocationId: delivery.returnLocationId,
        tulipInsuranceMode,
        promoCode,
        partnerCode,
        partnerPerk,
        advisorConversationId,
        resumeReservationId: readPendingCheckout(storeId),
        checkoutFields,
      });

      const result = await createReservation(payload);
      if (!result.success) {
        throw new SubmitError(
          result.error,
          sanitizeTranslationParams(result.errorParams),
          result.details?.code === "checkout_fields_invalid" ? result.details.issues : [],
        );
      }
      return result;
    },
    onSuccess: (result) => {
      setServerError(null);
      setIsRedirecting(true);

      // A test checkout counts in no funnel and no store statistic: the server
      // records `test_reservation_completed` for it (lib/test-reservations).
      if (!isTestMode) {
        trackEvent({
          eventType: "checkout_completed",
          metadata: {
            reservationId: result.reservationId,
            itemCount: items.length,
            subtotal,
            total: totals.total,
            reservationMode,
          },
        });
        // Captured client-side so the PostHog funnel keeps the browser's
        // distinct_id; the server-side event is attributed to the customer.
        posthog.capture(productAnalyticsEvents.checkoutCompleted, {
          ...checkoutAnalyticsBaseProperties,
          store_id: storeId,
          reservation_id: result.reservationId,
          reservation_mode: reservationMode,
          item_count: items.length,
          subtotal_amount_cents: Math.round(subtotal * 100),
          total_amount_cents: Math.round(totals.total * 100),
        });
      }

      if (reservationMode === "payment" && result.paymentUrl) {
        // A test reservation is never resumed: its payment page is simulated, on
        // this host, where the test-mode cookie lives. Its record replaces any
        // resume hint this browser held and never resumes.
        if (isTestMode) {
          writePendingCheckout({ storeId, reservationId: result.reservationId, resumable: false });
          window.location.assign(getUrl(testPaymentPath(result.reservationId)));
          return;
        }
        writePendingCheckout({ storeId, reservationId: result.reservationId, resumable: true });
        trackEvent({
          eventType: "payment_initiated",
          metadata: { reservationId: result.reservationId, amount: totals.amountDueNow },
        });
        window.location.assign(result.paymentUrl);
        return;
      }

      // A request is never resumed; the record only lets the confirmation page
      // empty this browser's cart, once. "Demande envoyée !": the action left
      // this browser a pass to that one screen.
      writePendingCheckout({ storeId, reservationId: result.reservationId, resumable: false });
      window.location.assign(
        result.instantAccessUrl ?? getUrl(`/confirmation/${result.reservationId}`),
      );
    },
    onError: (error) => {
      setIsRedirecting(false);
      const message = error instanceof SubmitError ? error.message : "errors.generic";
      const params = error instanceof SubmitError ? error.params : {};
      if (error instanceof SubmitError && error.fieldIssues.length > 0) {
        onCheckoutFieldIssues(error.fieldIssues);
      }

      if (message === PARTNER_PERK_UNAVAILABLE_ERROR) onPartnerPerkUnavailable();

      if (message === ADVANCE_NOTICE_ERROR) {
        onAdvanceNoticeRejected({
          advanceNoticeMinutes:
            typeof params.advanceNoticeMinutes === "number"
              ? params.advanceNoticeMinutes
              : undefined,
          minimumStartTime:
            typeof params.minimumStartTime === "string" ? params.minimumStartTime : undefined,
        });
      }

      posthog.capture(productAnalyticsEvents.checkoutSubmitFailed, {
        ...checkoutAnalyticsBaseProperties,
        ...(isTestMode ? { is_test: true } : {}),
        store_id: storeId,
        error_code: message,
        failure_source: message.startsWith("errors.") ? "server" : "client_validation",
      });

      setServerError({
        message,
        params,
        step:
          message === ADVANCE_NOTICE_ERROR
            ? "confirm"
            : getStepForErrorKey(message, isDeliveryEnabled, hasDetailsStep),
      });
    },
  });

  const submit = useCallback(
    async (values: CheckoutFormValues) => {
      if (mutation.isPending || isRedirecting) return;
      try {
        await mutation.mutateAsync(values);
      } catch {
        // Surfaced through `serverError`.
      }
    },
    [mutation, isRedirecting],
  );

  const clearServerError = useCallback(() => setServerError(null), []);

  return {
    submit,
    isSubmitting: mutation.isPending || isRedirecting,
    serverError,
    clearServerError,
  };
};

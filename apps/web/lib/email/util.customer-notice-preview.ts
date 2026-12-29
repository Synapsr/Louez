import {
  composeDepositAuthorizationRequestEmail,
  composePartialReturnEmail,
  composePaymentRequestEmail,
  composeRequestRejectedEmail,
  type ComposedEmail,
  type PartialReturnDetails,
} from "./compose";
import { getLocaleFromCountry, resolveReservationEmailLocale } from "./i18n";
import type { ManualEmailRenderContext } from "./manual-reservation-email-core";
import {
  ReservationModifiedEmail,
  getReservationModifiedEmailSubject,
} from "./templates/reservation-modified";

interface Period {
  startDate: Date;
  endDate: Date;
}

/**
 * An e-mail an action of the dashboard sends the customer, with what the
 * action has on screen: what "See the e-mail" renders before anything is sent.
 */
export type CustomerNoticePreview =
  | { kind: "reservationModified"; previousPeriod: Period | null; period: Period }
  | { kind: "requestRejected"; reason?: string | null }
  | { kind: "partialReturn"; partialReturn: PartialReturnDetails }
  | {
      kind: "paymentRequest";
      amount: number;
      /** As the action states it (`paymentRequestTerms`). */
      description: string;
      currency: string;
      customMessage?: string;
    }
  | {
      kind: "depositAuthorizationRequest";
      amount: number;
      currency: string;
      /** Their card only answers for it: nothing is blocked. */
      imprint?: boolean;
      customMessage?: string;
    };

/**
 * Composes the notice as its send composes it, from the reservation's render
 * context. The links a send mints (payment, deposit authorization) are not
 * minted for a preview: the reservation's page stands in for them.
 */
export function composeCustomerNoticePreview(
  context: ManualEmailRenderContext,
  preview: CustomerNoticePreview,
): ComposedEmail {
  const { store, customer, reservation } = context;
  const locale = resolveReservationEmailLocale(reservation.locale, store.settings?.country);
  const logoUrl = context.logoUrl;

  switch (preview.kind) {
    case "reservationModified": {
      // The modification notice speaks the store country's language (lib/reservations/modification-email.ts).
      const modifiedLocale = getLocaleFromCountry(store.settings?.country);
      return {
        subject: `${getReservationModifiedEmailSubject(reservation.number, modifiedLocale)} - ${store.name}`,
        element: ReservationModifiedEmail({
          storeName: store.name,
          logoUrl,
          primaryColor: store.theme?.primaryColor || "#0066FF",
          storeAddress: store.address,
          storePhone: store.phone,
          storeEmail: store.email,
          storeTimezone: store.settings?.timezone,
          storeCountry: store.settings?.country,
          customerFirstName: customer.firstName,
          reservationNumber: reservation.number,
          previousStartDate: preview.previousPeriod?.startDate,
          previousEndDate: preview.previousPeriod?.endDate,
          startDate: preview.period.startDate,
          endDate: preview.period.endDate,
          reservationUrl: context.reservationUrl,
          locale: modifiedLocale,
        }),
      };
    }

    case "requestRejected":
      return composeRequestRejectedEmail({
        store,
        customer,
        reservationNumber: reservation.number,
        reason: preview.reason,
        customContent: context.notificationContent?.requestRejected,
        locale,
        logoUrl,
      });

    case "partialReturn":
      return composePartialReturnEmail({
        store,
        customer,
        reservationNumber: reservation.number,
        partialReturn: preview.partialReturn,
        customContent: context.notificationContent?.partialReturn,
        locale,
        logoUrl,
      });

    case "paymentRequest":
      return composePaymentRequestEmail({
        store,
        customer,
        reservationNumber: reservation.number,
        amount: preview.amount,
        description: preview.description,
        paymentUrl: context.reservationUrl,
        currency: preview.currency,
        customMessage: preview.customMessage,
        customContent: context.notificationContent?.paymentRequested,
        locale,
        logoUrl,
      });

    case "depositAuthorizationRequest":
      return composeDepositAuthorizationRequestEmail({
        store,
        customer,
        reservationNumber: reservation.number,
        depositAmount: preview.amount,
        imprint: preview.imprint,
        authorizationUrl: context.reservationUrl,
        currency: preview.currency,
        customMessage: preview.customMessage,
        customContent: context.notificationContent?.depositAuthorizationRequested,
        locale,
        logoUrl,
      });
  }
}

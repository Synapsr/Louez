import { render } from "@react-email/render";
import type {
  CustomerNotificationTemplate,
  CustomerTemplateNotificationEventType,
} from "@louez/types";

import { getPaymentInstructionsText } from "@/lib/reservations/util.payment-instructions";
import {
  mergeTemplateWithLegacy,
  type LegacyCustomerEmailSettings,
} from "@/lib/notifications/util.customer-email-content";

import {
  composeReminderPickupEmail,
  composeReminderReturnEmail,
  type ComposeStore,
  type ComposedEmail,
} from "./compose";
import { getEmailTranslations, type EmailLocale } from "./i18n";
import type { EmailItem } from "./templates/components";
import { DEFAULT_PRIMARY_COLOR } from "./templates/components/theme";
import { DepositAuthorizationRequestEmail } from "./templates/deposit-authorization-request";
import { PaymentRequestEmail } from "./templates/payment-request";
import { QuoteSentEmail } from "./templates/quote-sent";
import { RequestAcceptedEmail } from "./templates/request-accepted";
import { RequestReceivedEmail } from "./templates/request-received";
import { RequestRejectedEmail } from "./templates/request-rejected";
import { ReservationCancelledEmail } from "./templates/reservation-cancelled";
import { ReservationConfirmationEmail } from "./templates/reservation-confirmation";
import { ThankYouReviewEmail } from "./templates/thank-you-review";

/** An event whose email the store can preview while it edits its template. */
export type CustomerNotificationPreviewEvent =
  | CustomerTemplateNotificationEventType
  | "thank_you_review";

export interface CustomerNotificationPreviewInput {
  eventType: CustomerNotificationPreviewEvent;
  /** The store as its emails show it; `emailSettings` holds what it saved before templates. */
  store: ComposeStore & {
    /** Resolved by the caller (`resolveEmailLogo(…, { preview: true })`). */
    logoUrl: string | null;
    emailSettings?: LegacyCustomerEmailSettings | null;
  };
  /** The template being edited, saved or not; none falls back as the send does. */
  template?: Pick<CustomerNotificationTemplate, "subject" | "emailMessage">;
  /** The lines the sample reservation lists: a few of the store's own products. */
  items: EmailItem[];
  locale: EmailLocale;
  /** When the sample reservation starts from; now by default. */
  now?: Date;
}

const SAMPLE_CUSTOMER = { firstName: "Alex", lastName: "Martin", email: "alex@example.com" };
const SAMPLE_NUMBER = "1042";
/** Links of a preview lead nowhere: nothing is minted for an email nobody receives. */
const SAMPLE_URL = "#";
const DAY_MS = 86_400_000;

/** A sample stay: three days from now, picked up at 09:00 and back two days later at 18:00 UTC. */
const samplePeriod = (now: Date) => {
  const day = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) + 3 * DAY_MS;
  return {
    startDate: new Date(day + 9 * 3_600_000),
    endDate: new Date(day + 2 * DAY_MS + 18 * 3_600_000),
  };
};

/**
 * The email a customer notification event sends, composed as its send
 * composes it (`dispatchCustomerNotification` → `lib/email/send.ts`), with
 * the store's branding, a sample reservation of its own products and the
 * template being edited: what "Personnaliser le modèle" shows before saving.
 *
 * The content follows the send's rule (`mergeTemplateWithLegacy`): the
 * template when there is one, else the older email settings. The review
 * request takes the Review Booster template it is given the same way.
 */
export function composeCustomerNotificationPreview({
  eventType,
  store,
  template,
  items,
  locale,
  now = new Date(),
}: CustomerNotificationPreviewInput): ComposedEmail {
  const t = getEmailTranslations(locale);
  const { startDate, endDate } = samplePeriod(now);
  const currency = store.settings?.currency || "EUR";
  const total = items.reduce((sum, item) => sum + item.totalPrice, 0);
  const amounts = { subtotal: total, total };
  const instructions = getPaymentInstructionsText(store.settings?.paymentInstructions);
  const paymentInstructions = instructions && { ...instructions, due: total, currency };
  const withNumber = (subject: string) => subject.replaceAll("{number}", SAMPLE_NUMBER);
  const fromStore = (subject: string) => `${withNumber(subject)} - ${store.name}`;

  const shared = {
    storeName: store.name,
    logoUrl: store.logoUrl,
    primaryColor: store.theme?.primaryColor || DEFAULT_PRIMARY_COLOR,
    storeAddress: store.address,
    storeEmail: store.email,
    storePhone: store.phone,
    storeTimezone: store.settings?.timezone,
    storeCountry: store.settings?.country,
    customerFirstName: SAMPLE_CUSTOMER.firstName,
    reservationNumber: SAMPLE_NUMBER,
    locale,
  };

  if (eventType === "thank_you_review") {
    // As lib/review-booster/automation.ts sends it: the template's subject and message.
    const review = template && { subject: template.subject, message: template.emailMessage };
    return {
      subject: review?.subject ? withNumber(review.subject) : fromStore(t.thankYouReview.subject),
      element: ThankYouReviewEmail({
        ...shared,
        startDate,
        endDate,
        reviewUrl: SAMPLE_URL,
        customContent: review,
      }),
    };
  }

  const content = mergeTemplateWithLegacy(eventType, template, store.emailSettings);
  const customSubject = (fallback: string) =>
    content?.subject ? withNumber(content.subject) : fromStore(fallback);

  switch (eventType) {
    case "customer_request_received":
      return {
        subject: customSubject(t.requestReceived.subject),
        element: RequestReceivedEmail({ ...shared, startDate, endDate, customContent: content }),
      };

    // A quote accepted takes the request-accepted email, with its own content.
    case "customer_request_accepted":
    case "customer_quote_accepted":
      return {
        subject: customSubject(t.requestAccepted.subject),
        element: RequestAcceptedEmail({
          ...shared,
          startDate,
          endDate,
          items,
          ...amounts,
          reservationUrl: SAMPLE_URL,
          contractUrl: SAMPLE_URL,
          paymentInstructions,
          customContent: content,
          currency,
        }),
      };

    case "customer_request_rejected":
      return {
        subject: customSubject(t.requestRejected.subject),
        element: RequestRejectedEmail({ ...shared, customContent: content }),
      };

    case "customer_reservation_confirmed":
      return {
        subject: customSubject(t.confirmReservation.subject),
        element: ReservationConfirmationEmail({
          ...shared,
          startDate,
          endDate,
          items: items.map((item) => ({ ...item, unitPrice: item.totalPrice / item.quantity })),
          ...amounts,
          reservationUrl: SAMPLE_URL,
          paymentInstructions,
          customContent: content,
          currency,
        }),
      };

    case "customer_reservation_cancelled":
      return {
        subject: customSubject(t.reservationCancelled.subject),
        element: ReservationCancelledEmail({
          ...shared,
          startDate,
          endDate,
          items,
          customContent: content,
        }),
      };

    case "customer_reminder_pickup":
    case "customer_reminder_return": {
      // The send hands the content in through the store's email settings, as here.
      const pickup = eventType === "customer_reminder_pickup";
      const composeStore: ComposeStore = {
        ...store,
        emailSettings: pickup
          ? { pickupReminderContent: content }
          : { returnReminderContent: content },
      };
      const composeArgs = {
        store: composeStore,
        customer: SAMPLE_CUSTOMER,
        locale,
        logoUrl: store.logoUrl,
      };
      return pickup
        ? composeReminderPickupEmail({
            ...composeArgs,
            // The sample is picked up and brought back at the store, at its address.
            reservation: { number: SAMPLE_NUMBER, startDate, placesRecorded: true },
            reservationUrl: SAMPLE_URL,
          })
        : composeReminderReturnEmail({
            ...composeArgs,
            reservation: { number: SAMPLE_NUMBER, endDate, placesRecorded: true },
          });
    }

    case "customer_payment_requested":
      // The template's message, above the note typed with each request.
      return {
        subject: customSubject(t.paymentRequest.subject),
        element: PaymentRequestEmail({
          ...shared,
          amount: total,
          // What the payment is for comes with each request; the sample names none.
          description: "",
          paymentUrl: SAMPLE_URL,
          customContent: content,
          currency,
        }),
      };

    case "customer_deposit_authorization_requested":
      return {
        subject: customSubject(t.depositAuthorizationRequest.subject),
        element: DepositAuthorizationRequestEmail({
          ...shared,
          depositAmount: total,
          authorizationUrl: SAMPLE_URL,
          customContent: content,
          currency,
        }),
      };

    case "customer_quote_sent":
      return {
        subject: customSubject(t.quoteSent.subject),
        element: QuoteSentEmail({
          ...shared,
          startDate,
          endDate,
          items,
          ...amounts,
          reservationUrl: SAMPLE_URL,
          customContent: content,
          currency,
        }),
      };
  }
}

/** {@link composeCustomerNotificationPreview}, rendered: the subject line and the email's HTML. */
export async function renderCustomerNotificationPreview(
  input: CustomerNotificationPreviewInput,
): Promise<{ subject: string; html: string }> {
  const { subject, element } = composeCustomerNotificationPreview(input);
  return { subject, html: await render(element) };
}

import { composeConfirmationPreview } from "@/lib/document-previews/compose-confirmation-preview";
import {
  DeleteAccountEmail,
  getDeleteAccountEmailSubject,
  getOtpEmailSubject,
  getPasswordChangedEmailSubject,
  PasswordChangedEmail,
} from "@louez/email/templates";

import {
  composeContractEmail,
  composeCustomMessageEmail,
  composeInstantAccessEmail,
  composeManualPaymentRequestEmail,
  composeReminderPickupEmail,
  composeReminderReturnEmail,
  type ComposeStore,
} from "@/lib/email/compose";
import { getEmailTranslations } from "@/lib/email/i18n";
import {
  BalanceLimitEmail,
  ContactMessageEmail,
  DepositAuthorizationRequestEmail,
  MagicLinkEmail,
  NewRequestLandlordEmail,
  OTPEmail,
  PaymentAdminEmail,
  PaymentConfirmationEmail,
  PaymentFailedEmail,
  PaymentRequestEmail,
  PartnerNotificationEmail,
  PhoneCallbackLandlordEmail,
  PlanOfferEmail,
  QuoteSentEmail,
  ReminderDigestAdminEmail,
  ReminderPickupAdminEmail,
  ReminderReturnAdminEmail,
  RequestAcceptedEmail,
  RequestReceivedEmail,
  RequestRejectedEmail,
  ReservationCancelledEmail,
  PartialReturnEmail,
  ReservationCompletedEmail,
  ReservationModifiedEmail,
  RewardUnlockedEmail,
  StripeAccountMigratedEmail,
  SupplierInvoiceReceivedEmail,
  TeamInvitationEmail,
  ThankYouReviewEmail,
  VerificationCodeEmail,
  VoiceNumberBillingEmail,
  StatusChangeAdminEmail,
  getPartnerNotificationSubject,
  getPaymentAdminEmailSubject,
  getPartialReturnEmailSubject,
  getReservationModifiedEmailSubject,
  getStatusChangeAdminEmailSubject,
  type PartnerNotification,
  type PaymentAdminEmailKind,
  type StatusChangeAdminEmailKind,
} from "@/lib/email/templates";
import { getPaymentInstructionsText } from "@/lib/reservations/util.payment-instructions";
import type { BalanceLimitVariant } from "@/lib/email/templates/balance-limit";
import type { VoiceNumberBillingVariant } from "@/lib/email/templates/voice-number-billing";

import {
  EMAIL_PREVIEW_LOCALES,
  PREVIEW_LINK_URL,
  PREVIEW_PAYMENT_INSTRUCTIONS,
  PREVIEW_STORE_NOTE,
  previewCustomer,
  previewReservation,
} from "./document-previews.fixtures";
import type {
  DocumentPreviewContext,
  DocumentPreviewStore,
  EmailDocumentPreview,
} from "./document-previews.types";

const { number, startDate, endDate, items, deposit, total } = previewReservation;
/** The amounts and places of the reservation e-mails: delivery fee, tax split, deposit apart. */
const reservationDetails = {
  subtotal: previewReservation.subtotal,
  deliveryFee: previewReservation.deliveryFee,
  total,
  deposit,
  taxRate: previewReservation.taxRate,
  subtotalExclTax: previewReservation.subtotalExclTax,
  taxAmount: previewReservation.taxAmount,
  taxDisplayMode: previewReservation.taxDisplayMode,
  ...previewReservation.delivery,
};
const url = PREVIEW_LINK_URL;

/** The props every store-branded template shares. Spread first, then add the specifics. */
const baseProps = ({ store, locale }: DocumentPreviewContext) => ({
  storeName: store.name,
  logoUrl: store.logoUrl,
  primaryColor: store.primaryColor,
  storeEmail: store.email,
  storePhone: store.phone,
  storeAddress: store.address,
  storeTimezone: store.timezone,
  storeCountry: store.country,
  customerFirstName: previewCustomer.firstName,
  reservationNumber: number,
  locale,
  currency: store.currency,
});

const toComposeStore = (store: DocumentPreviewStore): ComposeStore => ({
  name: store.name,
  email: store.email,
  phone: store.phone,
  address: store.address,
  theme: { primaryColor: store.primaryColor },
  settings: {
    currency: store.currency,
    country: store.country,
    timezone: store.timezone,
    paymentInstructions: PREVIEW_PAYMENT_INSTRUCTIONS,
  },
});

/** The store's payment instructions, for the whole total. */
const paymentInstructionsOf = ({ store }: DocumentPreviewContext) => {
  const instructions = getPaymentInstructionsText(PREVIEW_PAYMENT_INSTRUCTIONS);
  return instructions && { ...instructions, due: total, currency: store.currency };
};

const composeArgs = ({ store, locale }: DocumentPreviewContext) => ({
  store: toComposeStore(store),
  customer: previewCustomer,
  locale,
  logoUrl: store.logoUrl,
});

/** The store's note when the gallery shows it: the free text an email sent by hand carries. */
const storeNoteOf = ({ storeNote }: DocumentPreviewContext) =>
  storeNote ? PREVIEW_STORE_NOTE : undefined;

/** The same note as the message of the store's notification settings. */
const customContentOf = ({ storeNote }: DocumentPreviewContext) =>
  storeNote ? { message: PREVIEW_STORE_NOTE } : undefined;

const withNumber = (subject: string) => subject.replace("{number}", number);
const fromStore = (subject: string, store: DocumentPreviewStore) => `${subject} - ${store.name}`;

const customerEmail = (
  definition: Omit<EmailDocumentPreview, "kind" | "group" | "locales">,
): EmailDocumentPreview => ({
  kind: "email",
  group: "customer-email",
  locales: EMAIL_PREVIEW_LOCALES,
  ...definition,
});

const storeEmail = (
  definition: Omit<EmailDocumentPreview, "kind" | "group" | "locales">,
): EmailDocumentPreview => ({
  kind: "email",
  group: "store-email",
  locales: EMAIL_PREVIEW_LOCALES,
  ...definition,
});

const platformEmail = (
  definition: Omit<EmailDocumentPreview, "kind" | "group" | "locales">,
): EmailDocumentPreview => ({
  kind: "email",
  group: "platform-email",
  locales: EMAIL_PREVIEW_LOCALES,
  ...definition,
});

const voiceNumberBilling = (
  variant: VoiceNumberBillingVariant,
  title: string,
  description: string,
): EmailDocumentPreview =>
  storeEmail({
    id: `voice-number-billing-${variant}`,
    title,
    description,
    compose: ({ store, locale }) => ({
      subject: getEmailTranslations(locale).voiceNumberBilling[variant].subject.replace(
        "{number}",
        "+33 2 98 11 22 33",
      ),
      element: VoiceNumberBillingEmail({
        variant,
        storeName: store.name,
        e164: "+33298112233",
        credits: 40,
        deadlineText: variant === "failed" ? "le 15 septembre 2026" : null,
        ctaUrl: url,
        locale,
      }),
    }),
  });

const balanceLimit = (
  variant: BalanceLimitVariant,
  title: string,
  description: string,
): EmailDocumentPreview =>
  storeEmail({
    id: `balance-limit-${variant}`,
    title,
    description,
    compose: ({ store, locale }) => ({
      subject: getEmailTranslations(locale).balanceLimit[variant].subject.replace(
        "{storeName}",
        store.name,
      ),
      element: BalanceLimitEmail({
        variant,
        storeName: store.name,
        balance: variant === "near" ? "12,34 €" : "23,45 €",
        limit: "23,45 €",
        ctaUrl: url,
        locale,
      }),
    }),
  });

/** The store owner's email about a reservation's payment. */
const paymentAdminPreview = (kind: PaymentAdminEmailKind, title: string, description: string) =>
  storeEmail({
    id: `payment-${kind}-admin`,
    title,
    description,
    compose: ({ store, locale }) => ({
      subject: getPaymentAdminEmailSubject(kind, number, locale),
      element: PaymentAdminEmail({
        kind,
        storeName: store.name,
        customer: previewCustomer,
        reservationNumber: number,
        startDate,
        endDate,
        amount: total,
        reservationTotal: total,
        dashboardUrl: url,
        locale,
        currency: store.currency,
        storeTimezone: store.timezone,
        storeCountryCode: store.country,
      }),
    }),
  });

/** The store owner's email about a change the customer made. */
const statusChangeAdminPreview = (
  kind: StatusChangeAdminEmailKind,
  title: string,
  description: string,
) =>
  storeEmail({
    id: `reservation-${kind}-admin`,
    title,
    description,
    compose: ({ store, locale }) => ({
      subject: getStatusChangeAdminEmailSubject(kind, number, locale),
      element: StatusChangeAdminEmail({
        kind,
        storeName: store.name,
        customer: previewCustomer,
        reservationNumber: number,
        startDate,
        endDate,
        reservationTotal: total,
        dashboardUrl: url,
        locale,
        currency: store.currency,
        storeTimezone: store.timezone,
        storeCountryCode: store.country,
      }),
    }),
  });

/** A partner's email (Liens partenaires): sent in the store's name to the partner. */
const partnerNotificationPreview = (
  notification: PartnerNotification,
  title: string,
  description: string,
) =>
  storeEmail({
    id: `partner-${notification.kind}`,
    title,
    description,
    compose: ({ store, locale }) => ({
      subject: getPartnerNotificationSubject(locale, store.name, notification),
      element: PartnerNotificationEmail({
        storeName: store.name,
        storeLogoUrl: store.logoUrl,
        primaryColor: store.primaryColor,
        partnerName: "Camping des Sables Blancs",
        notification,
        spaceUrl: url,
        locale,
      }),
    }),
  });

export const EMAIL_DOCUMENT_PREVIEWS: readonly EmailDocumentPreview[] = [
  // ----- Customer-facing -----
  customerEmail({
    id: "reservation-confirmation",
    title: "Confirmation de réservation",
    description: "Réservation payée ou confirmée par le loueur.",
    compose: (context) =>
      composeConfirmationPreview({
        ...baseProps(context),
        startDate,
        endDate,
        items,
        ...reservationDetails,
        reservationUrl: url,
        customContent: customContentOf(context),
      }),
  }),
  customerEmail({
    id: "reservation-confirmation-contract",
    title: "Confirmation avec contrat à signer",
    description: "La même confirmation quand le contrat attend la signature du client.",
    compose: (context) =>
      composeConfirmationPreview({
        ...baseProps(context),
        startDate,
        endDate,
        items,
        ...reservationDetails,
        reservationUrl: url,
        contractSignatureUrl: url,
        customContent: customContentOf(context),
      }),
  }),
  customerEmail({
    id: "request-received",
    title: "Demande reçue",
    description: "Accusé de réception d'une demande de réservation en mode demande.",
    compose: (context) => ({
      subject: fromStore(
        withNumber(getEmailTranslations(context.locale).requestReceived.subject),
        context.store,
      ),
      element: RequestReceivedEmail({
        ...baseProps(context),
        startDate,
        endDate,
        customContent: customContentOf(context),
      }),
    }),
  }),
  customerEmail({
    id: "request-accepted",
    title: "Demande acceptée",
    description: "Le loueur accepte la demande, avec contrat, CGV et lien de paiement.",
    compose: (context) => ({
      subject: fromStore(
        withNumber(getEmailTranslations(context.locale).requestAccepted.subject),
        context.store,
      ),
      element: RequestAcceptedEmail({
        ...baseProps(context),
        startDate,
        endDate,
        items,
        ...reservationDetails,
        reservationUrl: url,
        contractUrl: url,
        termsUrl: url,
        paymentUrl: url,
        customContent: customContentOf(context),
      }),
    }),
  }),
  customerEmail({
    id: "request-accepted-offline",
    title: "Demande acceptée (sans paiement en ligne)",
    description:
      "Le loueur accepte la demande ; pas de paiement en ligne ni de CGV : ses consignes de paiement et le contrat.",
    compose: (context) => ({
      subject: fromStore(
        withNumber(getEmailTranslations(context.locale).requestAccepted.subject),
        context.store,
      ),
      element: RequestAcceptedEmail({
        ...baseProps(context),
        startDate,
        endDate,
        items,
        ...reservationDetails,
        reservationUrl: url,
        contractUrl: url,
        paymentInstructions: paymentInstructionsOf(context),
        customContent: customContentOf(context),
      }),
    }),
  }),
  customerEmail({
    id: "request-rejected",
    title: "Demande refusée",
    description: "Le loueur refuse la demande, avec un motif.",
    compose: (context) => ({
      subject: fromStore(
        withNumber(getEmailTranslations(context.locale).requestRejected.subject),
        context.store,
      ),
      element: RequestRejectedEmail({
        ...baseProps(context),
        reason: "Matériel indisponible sur ces dates.",
        customContent: customContentOf(context),
      }),
    }),
  }),
  customerEmail({
    id: "quote-sent",
    title: "Devis envoyé",
    description: "Devis transmis au client depuis le tableau de bord.",
    compose: (context) => ({
      subject: fromStore(
        withNumber(getEmailTranslations(context.locale).quoteSent.subject),
        context.store,
      ),
      element: QuoteSentEmail({
        ...baseProps(context),
        startDate,
        endDate,
        items,
        ...reservationDetails,
        reservationUrl: url,
      }),
    }),
  }),
  customerEmail({
    id: "reservation-modified",
    title: "Réservation modifiée",
    description: "Les dates de la réservation ont changé.",
    compose: (context) => ({
      subject: fromStore(getReservationModifiedEmailSubject(number, context.locale), context.store),
      element: ReservationModifiedEmail({
        ...baseProps(context),
        previousStartDate: previewReservation.previousStartDate,
        previousEndDate: previewReservation.previousEndDate,
        startDate,
        endDate,
        reservationUrl: url,
      }),
    }),
  }),
  customerEmail({
    id: "reservation-cancelled",
    title: "Réservation annulée",
    description: "Le loueur annule la réservation : dates, matériel et contact.",
    compose: (context) => ({
      subject: fromStore(
        withNumber(getEmailTranslations(context.locale).reservationCancelled.subject),
        context.store,
      ),
      element: ReservationCancelledEmail({
        ...baseProps(context),
        startDate,
        endDate,
        items,
        storefrontUrl: url,
        customContent: customContentOf(context),
      }),
    }),
  }),
  customerEmail({
    id: "partial-return",
    title: "Retour partiel",
    description:
      "Une partie du matériel revient pendant la location : ce qui est rendu, ce qui reste loué, montant et caution inchangés.",
    compose: (context) => ({
      subject: getPartialReturnEmailSubject(context.locale, number, context.store.name),
      element: PartialReturnEmail({
        ...baseProps(context),
        // Returned the morning after pickup: one paddle and its unit, the rest still out.
        returnedAt: new Date(startDate.getTime() + 26 * 3_600_000),
        returned: [{ name: items[0].name, quantity: 1, units: ["PAD-07"] }],
        stillOut: [
          { name: items[0].name, quantity: 1 },
          { name: items[1].name, quantity: items[1].quantity },
        ],
        endDate,
        depositHeld: deposit > 0,
        customContent: customContentOf(context),
      }),
    }),
  }),
  customerEmail({
    id: "reservation-completed",
    title: "Réservation terminée",
    description: "Matériel rendu, caution restituée.",
    compose: (context) => ({
      subject: fromStore(
        withNumber(getEmailTranslations(context.locale).reservationCompleted.subject),
        context.store,
      ),
      element: ReservationCompletedEmail({
        ...baseProps(context),
        startDate,
        endDate,
        depositAmount: deposit,
        depositReturned: true,
        storefrontUrl: url,
      }),
    }),
  }),
  customerEmail({
    id: "reminder-pickup",
    title: "Rappel de retrait",
    description: "Envoyé la veille du début de la location.",
    compose: (context) =>
      composeReminderPickupEmail({
        ...composeArgs(context),
        reservation: { number, startDate, ...previewReservation.delivery },
        reservationUrl: url,
        additionalMessage: storeNoteOf(context),
      }),
  }),
  customerEmail({
    id: "reminder-pickup-contract",
    title: "Rappel de retrait avec contrat à signer",
    description: "Le même rappel quand le client n'a pas encore signé le contrat.",
    compose: (context) =>
      composeReminderPickupEmail({
        ...composeArgs(context),
        reservation: { number, startDate, ...previewReservation.delivery },
        reservationUrl: url,
        contractSignatureUrl: url,
        additionalMessage: storeNoteOf(context),
      }),
  }),
  customerEmail({
    id: "reminder-return",
    title: "Rappel de retour",
    description: "Envoyé la veille de la fin de la location.",
    compose: (context) =>
      composeReminderReturnEmail({
        ...composeArgs(context),
        reservation: { number, endDate, ...previewReservation.delivery },
        additionalMessage: storeNoteOf(context),
      }),
  }),
  customerEmail({
    id: "instant-access",
    title: "Accès à la réservation",
    description: "Lien d'accès envoyé manuellement, avec appel au paiement.",
    compose: (context) =>
      composeInstantAccessEmail({
        ...composeArgs(context),
        reservation: { number, startDate, endDate, totalAmount: total },
        items,
        accessUrl: url,
        showPaymentCta: true,
        additionalMessage: storeNoteOf(context),
      }),
  }),
  customerEmail({
    id: "contract",
    title: "Contrat à signer",
    description: "Le loueur envoie le contrat au client depuis le tableau de bord.",
    compose: (context) =>
      composeContractEmail({
        ...composeArgs(context),
        reservationNumber: number,
        contractUrl: url,
        additionalMessage: storeNoteOf(context),
      }),
  }),
  customerEmail({
    id: "custom-message",
    title: "Message personnalisé",
    description: "Message libre du loueur à propos d'une réservation.",
    compose: (context) =>
      composeCustomMessageEmail({
        ...composeArgs(context),
        reservationNumber: number,
        message: "Bonjour,\n\nvoici un petit mot personnalisé.\nÀ très vite !",
        reservationUrl: url,
      }),
  }),
  customerEmail({
    id: "payment-request-stripe",
    title: "Demande de paiement (Stripe)",
    description: "Lien de paiement en ligne pour le solde.",
    compose: (context) => ({
      subject: fromStore(
        withNumber(getEmailTranslations(context.locale).paymentRequest.subject),
        context.store,
      ),
      element: PaymentRequestEmail({
        ...baseProps(context),
        amount: total,
        description: "Solde de la réservation",
        paymentUrl: url,
        customMessage: storeNoteOf(context),
      }),
    }),
  }),
  customerEmail({
    id: "payment-request-manual",
    title: "Demande de paiement (manuel)",
    description: "Le loueur demande un règlement hors ligne.",
    compose: (context) =>
      composeManualPaymentRequestEmail({
        ...composeArgs(context),
        reservationNumber: number,
        amount: total,
        reservationUrl: url,
        additionalMessage: storeNoteOf(context),
      }),
  }),
  customerEmail({
    id: "payment-confirmation",
    title: "Paiement confirmé",
    description: "Reçu après un paiement réussi.",
    compose: (context) => ({
      subject: fromStore(
        withNumber(getEmailTranslations(context.locale).paymentConfirmation.subject),
        context.store,
      ),
      element: PaymentConfirmationEmail({
        ...baseProps(context),
        paymentAmount: total,
        paymentDate: startDate,
        paymentMethod: "card",
        reservationUrl: url,
      }),
    }),
  }),
  customerEmail({
    id: "payment-failed",
    title: "Échec de paiement",
    description: "Le prélèvement a échoué, le client doit réessayer.",
    compose: (context) => ({
      subject: fromStore(
        withNumber(getEmailTranslations(context.locale).paymentFailed.subject),
        context.store,
      ),
      element: PaymentFailedEmail({
        ...baseProps(context),
        paymentAmount: total,
        errorMessage: "Carte expirée",
        paymentUrl: url,
      }),
    }),
  }),
  customerEmail({
    id: "deposit-authorization-request",
    title: "Autorisation de caution",
    description: "Demande d'empreinte bancaire pour la caution.",
    compose: (context) => ({
      subject: fromStore(
        withNumber(getEmailTranslations(context.locale).depositAuthorizationRequest.subject),
        context.store,
      ),
      element: DepositAuthorizationRequestEmail({
        ...baseProps(context),
        depositAmount: deposit,
        authorizationUrl: url,
        customMessage: storeNoteOf(context),
      }),
    }),
  }),
  customerEmail({
    id: "verification-code",
    title: "Code de connexion client",
    description: "Code à usage unique pour l'espace client de la boutique.",
    compose: (context) => ({
      subject: fromStore(
        getEmailTranslations(context.locale).verificationCode.subject.replace("{code}", "482913"),
        context.store,
      ),
      element: VerificationCodeEmail({ ...baseProps(context), code: "482913" }),
    }),
  }),
  customerEmail({
    id: "thank-you-review",
    title: "Merci et demande d'avis",
    description: "Envoyé après la location pour recueillir un avis.",
    compose: (context) => ({
      subject: fromStore(
        getEmailTranslations(context.locale).thankYouReview.subject,
        context.store,
      ),
      element: ThankYouReviewEmail({ ...baseProps(context), startDate, endDate, reviewUrl: url }),
    }),
  }),
  customerEmail({
    id: "reward-unlocked",
    title: "Récompense de parrainage",
    description: "Le loueur gagne des réservations offertes grâce à un parrainage.",
    compose: (context) => ({
      subject: fromStore(
        getEmailTranslations(context.locale).rewardUnlocked.subject,
        context.store,
      ),
      element: RewardUnlockedEmail({
        ...baseProps(context),
        storeLogoUrl: context.store.logoUrl,
        referredStoreName: "Kayak & Co",
        kind: "free_reservations",
        freeReservations: 5,
        rewardValue: "49€",
        ctaUrl: url,
      }),
    }),
  }),

  // ----- Store owner / team -----
  storeEmail({
    id: "new-request-landlord",
    title: "Nouvelle demande",
    description: "Le loueur reçoit une demande de réservation à traiter.",
    compose: ({ store, locale }) => ({
      subject: withNumber(getEmailTranslations(locale).newRequestLandlord.subject),
      element: NewRequestLandlordEmail({
        storeName: store.name,
        customerFirstName: previewCustomer.firstName,
        customerLastName: previewCustomer.lastName,
        customerEmail: previewCustomer.email,
        reservationNumber: number,
        startDate,
        endDate,
        total,
        customerNotes: "Est-ce possible de récupérer le matériel dès 8h ?",
        dashboardUrl: url,
        locale,
        currency: store.currency,
        storeTimezone: store.timezone,
        storeCountryCode: store.country,
      }),
    }),
  }),
  statusChangeAdminPreview(
    "confirmed",
    "Réservation confirmée par le client (loueur)",
    "Le loueur est prévenu que le client a confirmé la réservation, en acceptant le devis.",
  ),
  statusChangeAdminPreview(
    "cancelled",
    "Demande annulée par le client (loueur)",
    "Le loueur est prévenu que le client a annulé sa demande de réservation.",
  ),
  statusChangeAdminPreview(
    "quote_declined",
    "Devis refusé par le client (loueur)",
    "Le loueur est prévenu que le client a refusé son devis.",
  ),
  paymentAdminPreview(
    "received",
    "Paiement reçu (loueur)",
    "Le loueur est prévenu qu'un client a payé sa réservation.",
  ),
  paymentAdminPreview(
    "failed",
    "Échec de paiement (loueur)",
    "Le loueur est prévenu qu'un paiement n'a pas abouti.",
  ),
  paymentAdminPreview(
    "disputed",
    "Paiement contesté (loueur)",
    "Le loueur est prévenu qu'un client conteste un paiement auprès de sa banque.",
  ),
  storeEmail({
    id: "reminder-pickup-admin",
    title: "Retrait à venir (loueur)",
    description: "Rappel au loueur d'un retrait le lendemain.",
    compose: ({ store, locale }) => ({
      subject: withNumber(getEmailTranslations(locale).reminderPickupAdmin.subject),
      element: ReminderPickupAdminEmail({
        ...baseProps({ store, locale }),
        customerLastName: previewCustomer.lastName,
        customerEmail: previewCustomer.email,
        customerPhone: previewCustomer.phone,
        startDate,
        total,
        ...previewReservation.delivery,
        dashboardUrl: url,
      }),
    }),
  }),
  storeEmail({
    id: "reminder-return-admin",
    title: "Retour à venir (loueur)",
    description: "Rappel au loueur d'un retour le lendemain.",
    compose: ({ store, locale }) => ({
      subject: withNumber(getEmailTranslations(locale).reminderReturnAdmin.subject),
      element: ReminderReturnAdminEmail({
        ...baseProps({ store, locale }),
        customerLastName: previewCustomer.lastName,
        customerEmail: previewCustomer.email,
        customerPhone: previewCustomer.phone,
        endDate,
        total,
        ...previewReservation.delivery,
        dashboardUrl: url,
      }),
    }),
  }),
  storeEmail({
    id: "reminder-digest-admin",
    title: "Programme du jour (loueur)",
    description: "Récapitulatif quotidien des retraits et retours.",
    compose: ({ store, locale }) => ({
      subject: getEmailTranslations(locale).reminderDigestAdmin.subject.replace(
        "{date}",
        "jeudi 6 août",
      ),
      element: ReminderDigestAdminEmail({
        storeName: store.name,
        dateLabel: "jeudi 6 août",
        // A delivery, a pickup at the store itself (no place) and a return to
        // the second location.
        pickups: [
          {
            number: "2026-0365",
            customerName: "Tanguy Le Goff",
            timeLabel: "09:00",
            place: {
              kind: "delivery",
              name: null,
              address: "Plage de Kerleven, 29940 La Forêt-Fouesnant",
            },
          },
          { number: "2026-0368", customerName: "Maïwenn Kerbrat", timeLabel: "14:30" },
        ],
        returns: [
          {
            number: "2026-0351",
            customerName: "Yann Guivarc'h",
            timeLabel: "18:00",
            place: {
              kind: "return",
              name: "Ar Mor Location Port-la-Forêt",
              address: "Quai Jacques Kerhoas, 29940 La Forêt-Fouesnant",
            },
          },
        ],
        dashboardUrl: url,
        locale,
      }),
    }),
  }),
  storeEmail({
    id: "phone-callback-landlord",
    title: "Client à rappeler",
    description: "L'agent vocal n'a pas pu finaliser l'appel et a pris un message.",
    compose: ({ store, locale }) => ({
      subject: getEmailTranslations(locale).phoneCallbackLandlord.subject.replace(
        "{store}",
        store.name,
      ),
      element: PhoneCallbackLandlordEmail({
        storeName: store.name,
        callerPhone: "+33 6 11 22 33 44",
        message:
          "Le client souhaite louer trois kayaks pour samedi et demande si un transport est possible.",
        conversationUrl: url,
        locale,
      }),
    }),
  }),
  voiceNumberBilling(
    "warning",
    "Numéro vocal : solde insuffisant",
    "Le renouvellement mensuel du numéro approche et les crédits IA manquent.",
  ),
  voiceNumberBilling(
    "failed",
    "Numéro vocal : renouvellement échoué",
    "Le renouvellement a échoué, le numéro sera libéré à la date limite.",
  ),
  voiceNumberBilling(
    "released",
    "Numéro vocal : numéro libéré",
    "Le numéro a été détaché de la boutique.",
  ),
  balanceLimit(
    "near",
    "Facturation : solde impayé proche de la limite",
    "Le solde impayé de la boutique approche de la limite fixée par Louez.",
  ),
  balanceLimit(
    "reached",
    "Facturation : limite du solde atteinte",
    "Le solde impayé a atteint sa limite, les nouvelles réservations sont suspendues.",
  ),
  storeEmail({
    id: "team-invitation",
    title: "Invitation d'équipe",
    description: "Un membre invite un collègue à rejoindre la boutique.",
    compose: ({ store, locale }) => ({
      subject: getEmailTranslations(locale)
        .teamInvitation.subject.replace("{inviterName}", "Morgane")
        .replace("{storeName}", store.name),
      element: TeamInvitationEmail({
        storeName: store.name,
        storeLogoUrl: store.logoUrl,
        primaryColor: store.primaryColor,
        inviterName: "Morgane",
        invitationUrl: url,
        locale,
      }),
    }),
  }),
  storeEmail({
    id: "supplier-invoice-received",
    title: "Facture fournisseur reçue",
    description: "Une facture est arrivée via la plateforme de dématérialisation.",
    compose: ({ store, locale }) => ({
      subject: getEmailTranslations(locale).supplierInvoiceReceived.subject,
      element: SupplierInvoiceReceivedEmail({
        storeName: store.name,
        sellerName: "Nautic Supply SAS",
        invoiceNumber: "F-2026-1187",
        totalInclTax: "1842.00",
        currency: store.currency,
        dashboardUrl: url,
        locale,
      }),
    }),
  }),
  storeEmail({
    id: "contact-message",
    title: "Message de contact",
    description:
      "Un visiteur écrit à la boutique depuis le formulaire de contact de la boutique en ligne.",
    compose: ({ store, locale }) => ({
      subject: getEmailTranslations(locale)
        .contactMessage.subject.replace("{name}", "Maëlle Kerjean")
        .replace("{store}", store.name),
      element: ContactMessageEmail({
        storeName: store.name,
        senderName: "Maëlle Kerjean",
        senderEmail: "maelle.kerjean@example.com",
        senderPhone: "+33 6 45 67 89 01",
        message: "Bonjour, vos paddles géants conviennent-ils à des enfants de 8 ans ?\nMerci !",
        locale,
      }),
    }),
  }),
  storeEmail({
    id: "plan-offer",
    title: "Offre d'abonnement",
    description:
      "Un abonnement aurait coûté moins cher à la boutique que ce qu'elle a payé ce mois-ci.",
    compose: ({ store, locale }) => ({
      subject: getEmailTranslations(locale)
        .planOffer.subjectCurrent.replace("{storeName}", store.name)
        .replace("{plan}", "Pro"),
      element: PlanOfferEmail({
        storeName: store.name,
        plan: "Pro",
        source: "service",
        period: "current",
        month: "août 2026",
        paid: "84,20 €",
        price: "29 €",
        priceWithVat: "34,80 €",
        savings: "55,20 €",
        ctaUrl: url,
        locale,
      }),
    }),
  }),
  storeEmail({
    id: "stripe-account-migrated",
    title: "Compte Stripe propre",
    description:
      "La boutique passe sur son propre compte Stripe ; Stripe vérifie encore le compte bancaire.",
    compose: ({ store, locale }) => ({
      subject: getEmailTranslations(locale).stripeAccountMigrated.subject.replace(
        "{storeName}",
        store.name,
      ),
      element: StripeAccountMigratedEmail({
        storeName: store.name,
        payoutsEnabled: false,
        ctaUrl: url,
        locale,
      }),
    }),
  }),
  partnerNotificationPreview(
    { kind: "booking", amount: "23,66 €", endDate: "9 août 2026" },
    "Partenaire : nouvelle réservation",
    "Une réservation est créditée à un partenaire (camping, hôtel…).",
  ),
  partnerNotificationPreview(
    { kind: "payout", amount: "118,30 €", month: "juillet 2026" },
    "Partenaire : paiement",
    "La boutique a payé ses commissions au partenaire.",
  ),
  partnerNotificationPreview(
    {
      kind: "statement",
      month: "juillet 2026",
      bookings: 5,
      due: "118,30 €",
      paid: "80,00 €",
      remaining: "38,30 €",
    },
    "Partenaire : relevé du mois",
    "Le relevé mensuel des réservations apportées par le partenaire.",
  ),

  // ----- Platform (Louez account) -----
  platformEmail({
    id: "otp",
    title: "Code de connexion Louez",
    description: "Code à usage unique pour se connecter au tableau de bord.",
    compose: ({ locale }) => ({
      subject: `${getOtpEmailSubject(locale, "sign-in")}: 482913`,
      element: OTPEmail({ otp: "482913", locale }),
    }),
  }),
  platformEmail({
    id: "magic-link",
    title: "Lien de connexion Louez",
    description: "Lien magique pour se connecter au tableau de bord.",
    compose: ({ locale }) => ({
      subject: null,
      element: MagicLinkEmail({ url, locale }),
    }),
  }),
  platformEmail({
    id: "otp-forget-password",
    title: "Code de réinitialisation du mot de passe",
    description: "Code à usage unique pour choisir un nouveau mot de passe.",
    compose: ({ locale }) => ({
      subject: `${getOtpEmailSubject(locale, "forget-password")}: 482913`,
      element: OTPEmail({ otp: "482913", locale, purpose: "forget-password" }),
    }),
  }),
  platformEmail({
    id: "password-changed",
    title: "Mot de passe ajouté, modifié ou retiré",
    description:
      "E-mail d'information envoyé à chaque changement de mot de passe, avec le lien « Ce n'était pas moi ».",
    compose: ({ locale }) => ({
      subject: getPasswordChangedEmailSubject(locale, "added"),
      element: PasswordChangedEmail({ event: "added", url, locale }),
    }),
  }),
  platformEmail({
    id: "delete-account",
    title: "Suppression de compte",
    description: "Confirmation avant suppression définitive du compte Louez.",
    compose: ({ locale }) => ({
      subject: getDeleteAccountEmailSubject(locale),
      element: DeleteAccountEmail({ url, locale }),
    }),
  }),
];

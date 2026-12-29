import type { ReactElement } from "react";
import type { EmailCustomContent, PaymentInstructions } from "@louez/types";

import {
  getEmailTranslations,
  getEmailTranslator,
  getDateFormatPatterns,
  type EmailLocale,
} from "./i18n";
import { formatEmailDateInStoreTimezone } from "./date-time";
import { reservationCurrency } from "@/lib/reservations/payment-billing-facts";
import { getPaymentInstructionsText } from "@/lib/reservations/util.payment-instructions";
import { toReservationEmailPlacesSource } from "./util.reservation-email-details";
import type { EmailItem } from "./templates/components/items-table";
import type { ReservationEmailPlacesSource } from "./templates/components/util.reservation-email-places";
import { DEFAULT_PRIMARY_COLOR } from "./templates/components/theme";
import { ContractEmail } from "./templates/contract";
import { CustomMessageEmail } from "./templates/custom-message";
import { DepositAuthorizationRequestEmail } from "./templates/deposit-authorization-request";
import { InstantAccessEmail } from "./templates/instant-access";
import { PartialReturnEmail, getPartialReturnEmailSubject } from "./templates/partial-return";
import { PaymentRequestEmail } from "./templates/payment-request";
import { ReminderPickupEmail } from "./templates/reminder-pickup";
import { ReminderReturnEmail } from "./templates/reminder-return";
import { RequestRejectedEmail } from "./templates/request-rejected";

/**
 * Subject + element composition for the emails that are also rendered in the
 * browser (dashboard preview). Everything here must stay isomorphic: no env,
 * no db, no transport — the server callers own logo resolution (cid inlining)
 * and URL minting, and hand the results in as plain values.
 */

export interface ComposeStore {
  name: string;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  theme?: { mode?: "light" | "dark"; primaryColor?: string } | null;
  settings?: {
    currency?: string;
    country?: string;
    timezone?: string;
    paymentInstructions?: PaymentInstructions | null;
  } | null;
  /** Only the store-configured content overrides matter to composition. */
  emailSettings?: {
    pickupReminderContent?: EmailCustomContent;
    returnReminderContent?: EmailCustomContent;
  } | null;
}

export interface ComposeCustomer {
  firstName: string;
  lastName: string;
  email: string;
}

export interface ComposedEmail {
  subject: string;
  element: ReactElement;
}

const primaryColorOf = (store: ComposeStore) => store.theme?.primaryColor || DEFAULT_PRIMARY_COLOR;

interface ComposeReminderPickupParams {
  store: ComposeStore;
  customer: ComposeCustomer;
  /** With where its legs happen: the reminder names the pickup's place. */
  reservation: ReservationEmailPlacesSource & { number: string; startDate: Date };
  reservationUrl: string;
  /** Set while the customer has not signed the contract: the reminder asks them to. */
  contractSignatureUrl?: string;
  additionalMessage?: string | null;
  locale?: EmailLocale;
  logoUrl: string | null;
}

export function composeReminderPickupEmail({
  store,
  customer,
  reservation,
  reservationUrl,
  contractSignatureUrl,
  additionalMessage,
  locale = "fr",
  logoUrl,
}: ComposeReminderPickupParams): ComposedEmail {
  const t = getEmailTranslations(locale);
  const customContent = store.emailSettings?.pickupReminderContent;
  const subject = customContent?.subject
    ? customContent.subject.replace("{number}", reservation.number)
    : `${t.reminderPickup.subject} - ${store.name}`;

  const element = ReminderPickupEmail({
    ...toReservationEmailPlacesSource(reservation),
    storeName: store.name,
    logoUrl,
    primaryColor: primaryColorOf(store),
    storeAddress: store.address,
    storeEmail: store.email,
    storePhone: store.phone,
    storeTimezone: store.settings?.timezone,
    storeCountry: store.settings?.country,
    customerFirstName: customer.firstName,
    reservationNumber: reservation.number,
    startDate: reservation.startDate,
    reservationUrl,
    contractSignatureUrl,
    customContent,
    additionalMessage,
    locale,
  });

  return { subject, element };
}

interface ComposeReminderReturnParams {
  store: ComposeStore;
  customer: ComposeCustomer;
  /** With where its legs happen: the reminder names the return's place. */
  reservation: ReservationEmailPlacesSource & { number: string; endDate: Date };
  additionalMessage?: string | null;
  locale?: EmailLocale;
  logoUrl: string | null;
}

export function composeReminderReturnEmail({
  store,
  customer,
  reservation,
  additionalMessage,
  locale = "fr",
  logoUrl,
}: ComposeReminderReturnParams): ComposedEmail {
  const translate = getEmailTranslator(locale);
  const customContent = store.emailSettings?.returnReminderContent;
  const formattedEndDate = formatEmailDateInStoreTimezone(
    reservation.endDate,
    locale,
    getDateFormatPatterns(locale).short,
    store.settings?.timezone,
    store.settings?.country,
  );
  const subject =
    customContent?.subject?.replace("{number}", reservation.number) ||
    `${translate("reminderReturn.subject", { date: formattedEndDate })} - ${store.name}`;

  const element = ReminderReturnEmail({
    ...toReservationEmailPlacesSource(reservation),
    storeName: store.name,
    logoUrl,
    primaryColor: primaryColorOf(store),
    storeAddress: store.address,
    storeEmail: store.email,
    storePhone: store.phone,
    storeTimezone: store.settings?.timezone,
    storeCountry: store.settings?.country,
    customerFirstName: customer.firstName,
    reservationNumber: reservation.number,
    endDate: reservation.endDate,
    customContent,
    additionalMessage,
    locale,
  });

  return { subject, element };
}

interface ComposeInstantAccessParams {
  store: ComposeStore;
  customer: ComposeCustomer;
  reservation: {
    number: string;
    startDate: Date;
    endDate: Date;
    totalAmount: number;
    /** Frozen at creation; null or absent for a reservation older than its own currency. */
    currency?: string | null;
  };
  items: EmailItem[];
  accessUrl: string;
  showPaymentCta: boolean;
  additionalMessage?: string | null;
  locale?: EmailLocale;
  logoUrl: string | null;
}

export function composeInstantAccessEmail({
  store,
  customer,
  reservation,
  items,
  accessUrl,
  showPaymentCta,
  additionalMessage,
  locale = "fr",
  logoUrl,
}: ComposeInstantAccessParams): ComposedEmail {
  const t = getEmailTranslations(locale);
  const subject = `${t.instantAccess.subject.replace("{number}", reservation.number)} - ${store.name}`;

  const element = InstantAccessEmail({
    storeName: store.name,
    logoUrl,
    primaryColor: primaryColorOf(store),
    storeAddress: store.address,
    storePhone: store.phone,
    storeEmail: store.email,
    storeTimezone: store.settings?.timezone,
    storeCountry: store.settings?.country,
    customerFirstName: customer.firstName,
    reservationNumber: reservation.number,
    startDate: reservation.startDate,
    endDate: reservation.endDate,
    items,
    totalAmount: reservation.totalAmount,
    accessUrl,
    showPaymentCta,
    additionalMessage,
    locale,
    currency: reservationCurrency(reservation.currency ?? null, store.settings ?? null),
  });

  return { subject, element };
}

interface ComposeContractParams {
  store: ComposeStore;
  customer: ComposeCustomer;
  reservationNumber: string;
  contractUrl: string;
  /** Set while the customer has not signed the contract: the email asks them to sign it. */
  contractSignatureUrl?: string;
  additionalMessage?: string | null;
  customSubject?: string | null;
  locale?: EmailLocale;
  logoUrl: string | null;
}

export function composeContractEmail({
  store,
  customer,
  reservationNumber,
  contractUrl,
  contractSignatureUrl,
  additionalMessage,
  customSubject,
  locale = "fr",
  logoUrl,
}: ComposeContractParams): ComposedEmail {
  const t = getEmailTranslations(locale);
  const subject =
    customSubject || `${t.contract.subject.replace("{number}", reservationNumber)} - ${store.name}`;

  const element = ContractEmail({
    storeName: store.name,
    logoUrl,
    primaryColor: primaryColorOf(store),
    storeEmail: store.email,
    storePhone: store.phone,
    storeAddress: store.address,
    customerFirstName: customer.firstName,
    reservationNumber,
    contractUrl,
    contractSignatureUrl,
    additionalMessage,
    locale,
  });

  return { subject, element };
}

interface ComposeManualPaymentRequestParams {
  store: ComposeStore;
  customer: ComposeCustomer;
  reservationNumber: string;
  amount: number;
  /** The reservation's currency; null or absent for one older than its own currency. */
  currency?: string | null;
  reservationUrl: string;
  additionalMessage?: string | null;
  customSubject?: string | null;
  locale?: EmailLocale;
  logoUrl: string | null;
}

export function composeManualPaymentRequestEmail({
  store,
  customer,
  reservationNumber,
  amount,
  currency,
  reservationUrl,
  additionalMessage,
  customSubject,
  locale = "fr",
  logoUrl,
}: ComposeManualPaymentRequestParams): ComposedEmail {
  const t = getEmailTranslations(locale);
  const subject =
    customSubject ||
    `${t.paymentRequest.subject.replace("{number}", reservationNumber)} - ${store.name}`;

  const element = PaymentRequestEmail({
    storeName: store.name,
    logoUrl,
    primaryColor: primaryColorOf(store),
    storeAddress: store.address,
    storeEmail: store.email,
    storePhone: store.phone,
    customerFirstName: customer.firstName,
    reservationNumber,
    amount,
    variant: "manual",
    paymentUrl: reservationUrl,
    instructions: getPaymentInstructionsText(store.settings?.paymentInstructions),
    customMessage: additionalMessage,
    locale,
    currency: reservationCurrency(currency ?? null, store.settings ?? null),
  });

  return { subject, element };
}

interface ComposeCustomMessageParams {
  store: ComposeStore;
  customer: ComposeCustomer;
  reservationNumber: string;
  message: string;
  reservationUrl: string;
  customSubject?: string | null;
  locale?: EmailLocale;
  logoUrl: string | null;
}

export function composeCustomMessageEmail({
  store,
  customer,
  reservationNumber,
  message,
  reservationUrl,
  customSubject,
  locale = "fr",
  logoUrl,
}: ComposeCustomMessageParams): ComposedEmail {
  const t = getEmailTranslations(locale);
  const subject =
    customSubject ||
    `${t.customMessage.subject.replace("{number}", reservationNumber)} - ${store.name}`;

  const element = CustomMessageEmail({
    storeName: store.name,
    logoUrl,
    primaryColor: primaryColorOf(store),
    storeEmail: store.email,
    storePhone: store.phone,
    storeAddress: store.address,
    customerFirstName: customer.firstName,
    reservationNumber,
    message,
    reservationUrl,
    locale,
  });

  return { subject, element };
}

interface ComposeRequestRejectedParams {
  store: ComposeStore;
  customer: ComposeCustomer;
  reservationNumber: string;
  reason?: string | null;
  /** The store's own wording (Settings > Notifications), when it has some. */
  customContent?: EmailCustomContent;
  locale?: EmailLocale;
  logoUrl: string | null;
}

/** The refusal of a request, with the reason the store gave. */
export function composeRequestRejectedEmail({
  store,
  customer,
  reservationNumber,
  reason,
  customContent,
  locale = "fr",
  logoUrl,
}: ComposeRequestRejectedParams): ComposedEmail {
  const t = getEmailTranslations(locale);
  const subject = customContent?.subject
    ? customContent.subject.replace("{number}", reservationNumber)
    : `${t.requestRejected.subject.replace("{number}", reservationNumber)} - ${store.name}`;

  const element = RequestRejectedEmail({
    storeName: store.name,
    logoUrl,
    primaryColor: primaryColorOf(store),
    storeEmail: store.email,
    storePhone: store.phone,
    storeAddress: store.address,
    customerFirstName: customer.firstName,
    reservationNumber,
    reason,
    customContent,
    locale,
  });

  return { subject, element };
}

/** What a partial return's receipt states: what came back, what is still out, until when. */
export interface PartialReturnDetails {
  returnedAt: Date;
  returned: Array<{ name: string; quantity: number; units: string[] }>;
  stillOut: Array<{ name: string; quantity: number }>;
  endDate: Date;
  depositHeld: boolean;
}

interface ComposePartialReturnParams {
  store: ComposeStore;
  customer: ComposeCustomer;
  reservationNumber: string;
  partialReturn: PartialReturnDetails;
  /** The store's own subject, greeting and message (notification settings). */
  customContent?: EmailCustomContent;
  locale?: EmailLocale;
  logoUrl: string | null;
}

/** The customer's receipt of a partial return. */
export function composePartialReturnEmail({
  store,
  customer,
  reservationNumber,
  partialReturn,
  customContent,
  locale = "fr",
  logoUrl,
}: ComposePartialReturnParams): ComposedEmail {
  const subject = customContent?.subject
    ? customContent.subject.replace("{number}", reservationNumber)
    : getPartialReturnEmailSubject(locale, reservationNumber, store.name);

  const element = PartialReturnEmail({
    storeName: store.name,
    logoUrl,
    primaryColor: primaryColorOf(store),
    storeAddress: store.address,
    storeEmail: store.email,
    storePhone: store.phone,
    storeTimezone: store.settings?.timezone,
    storeCountry: store.settings?.country,
    customerFirstName: customer.firstName,
    reservationNumber,
    ...partialReturn,
    customContent,
    locale,
  });

  return { subject, element };
}

interface ComposePaymentRequestParams {
  store: ComposeStore;
  customer: ComposeCustomer;
  reservationNumber: string;
  amount: number;
  description: string;
  paymentUrl: string;
  /** The reservation's currency; null or absent for one older than it, which states the store's. */
  currency?: string | null;
  customMessage?: string;
  /** The store's template for this email (Settings > Notifications): its subject and its message. */
  customContent?: EmailCustomContent;
  locale?: EmailLocale;
  logoUrl: string | null;
}

/** A request to pay online (the balance or another amount), with its payment link. */
export function composePaymentRequestEmail({
  store,
  customer,
  reservationNumber,
  amount,
  description,
  paymentUrl,
  currency,
  customMessage,
  customContent,
  locale = "fr",
  logoUrl,
}: ComposePaymentRequestParams): ComposedEmail {
  const t = getEmailTranslations(locale);
  const subject = customContent?.subject
    ? customContent.subject.replace("{number}", reservationNumber)
    : `${t.paymentRequest.subject.replace("{number}", reservationNumber)} - ${store.name}`;

  const element = PaymentRequestEmail({
    storeName: store.name,
    logoUrl,
    primaryColor: primaryColorOf(store),
    storeAddress: store.address,
    storeEmail: store.email,
    storePhone: store.phone,
    customerFirstName: customer.firstName,
    reservationNumber,
    amount,
    description,
    paymentUrl,
    customMessage,
    customContent,
    locale,
    currency: reservationCurrency(currency ?? null, store.settings ?? null),
  });

  return { subject, element };
}

interface ComposeDepositAuthorizationRequestParams {
  store: ComposeStore;
  customer: ComposeCustomer;
  reservationNumber: string;
  depositAmount: number;
  authorizationUrl: string;
  /** Who blocks it on the customer's card, by its name; Stripe otherwise. */
  processorName?: string;
  /** Their card only answers for it: nothing is blocked. */
  imprint?: boolean;
  /** The reservation's currency; null or absent for one older than it, which states the store's. */
  currency?: string | null;
  customMessage?: string;
  /** The store's template for this email (Settings > Notifications): its subject and its message. */
  customContent?: EmailCustomContent;
  locale?: EmailLocale;
  logoUrl: string | null;
}

/** A request to authorize the deposit hold, with its link. */
export function composeDepositAuthorizationRequestEmail({
  store,
  customer,
  reservationNumber,
  depositAmount,
  authorizationUrl,
  processorName,
  imprint,
  currency,
  customMessage,
  customContent,
  locale = "fr",
  logoUrl,
}: ComposeDepositAuthorizationRequestParams): ComposedEmail {
  const t = getEmailTranslations(locale);
  const subject = customContent?.subject
    ? customContent.subject.replace("{number}", reservationNumber)
    : `${t.depositAuthorizationRequest.subject.replace("{number}", reservationNumber)} - ${store.name}`;

  const element = DepositAuthorizationRequestEmail({
    storeName: store.name,
    logoUrl,
    primaryColor: primaryColorOf(store),
    storeAddress: store.address,
    storeEmail: store.email,
    storePhone: store.phone,
    customerFirstName: customer.firstName,
    reservationNumber,
    depositAmount,
    authorizationUrl,
    processorName,
    imprint,
    customMessage,
    customContent,
    locale,
    currency: reservationCurrency(currency ?? null, store.settings ?? null),
  });

  return { subject, element };
}

import { render } from "@react-email/render";
import { env } from "@/env";
import { sendEmail, type EmailAttachment } from "./client";
import { db } from "@louez/db";
import { emailLogs } from "@louez/db";
import { and, eq } from "drizzle-orm";
import { getEmailTranslations, type EmailLocale } from "./i18n";
import { getLogoForLightBackground } from "@louez/utils";
import { resolveEmailLogo } from "./logo";
import { reservationCurrency as currencyOfReservation } from "@/lib/reservations/payment-billing-facts";
import {
  composeInstantAccessEmail,
  composeReminderPickupEmail,
  composeReminderReturnEmail,
} from "./compose";
import type { EmailCustomContent } from "@louez/types";
import {
  toReservationEmailProps,
  toReservationEmailPlacesSource,
  type ReservationEmailDetails,
} from "./util.reservation-email-details";
import type { ReservationEmailPlacesSource } from "./templates/components/util.reservation-email-places";
import type { EmailItem } from "./templates/components";
import {
  VerificationCodeEmail,
  ReservationConfirmationEmail,
  ReservationModifiedEmail,
  getReservationModifiedEmailSubject,
  ReservationCancelledEmail,
  PartialReturnEmail,
  getPartialReturnEmailSubject,
  ReservationCompletedEmail,
  RequestReceivedEmail,
  RequestAcceptedEmail,
  RequestRejectedEmail,
  ReminderPickupAdminEmail,
  ReminderReturnAdminEmail,
  ReminderDigestAdminEmail,
  type DigestEntry,
  NewRequestLandlordEmail,
  PaymentAdminEmail,
  getPaymentAdminEmailSubject,
  type PaymentAdminEmailKind,
  StatusChangeAdminEmail,
  getStatusChangeAdminEmailSubject,
  type StatusChangeAdminEmailKind,
  PhoneCallbackLandlordEmail,
  ContactMessageEmail,
  VoiceNumberBillingEmail,
  BalanceLimitEmail,
  PlanOfferEmail,
  StripeAccountMigratedEmail,
  TeamInvitationEmail,
  RewardUnlockedEmail,
  ThankYouReviewEmail,
  PaymentConfirmationEmail,
  PaymentFailedEmail,
  PaymentRequestEmail,
  DepositAuthorizationRequestEmail,
  QuoteSentEmail,
  SupplierInvoiceReceivedEmail,
  PartnerNotificationEmail,
  getPartnerNotificationSubject,
  type PartnerNotification,
} from "./templates";

interface Store {
  id: string;
  name: string;
  logoUrl?: string | null;
  darkLogoUrl?: string | null;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  theme?: {
    mode?: "light" | "dark";
    primaryColor?: string;
  } | null;
  settings?: {
    currency?: string;
    country?: string;
    timezone?: string;
  } | null;
  emailSettings?: {
    confirmationEnabled?: boolean;
    reminderPickupEnabled?: boolean;
    reminderReturnEnabled?: boolean;
    replyToEmail?: string | null;
    defaultSignature?: string;
    confirmationContent?: import("@louez/types").EmailCustomContent;
    rejectionContent?: import("@louez/types").EmailCustomContent;
    pickupReminderContent?: import("@louez/types").EmailCustomContent;
    returnReminderContent?: import("@louez/types").EmailCustomContent;
    requestAcceptedContent?: import("@louez/types").EmailCustomContent;
    requestReceivedContent?: import("@louez/types").EmailCustomContent;
  } | null;
}

type StoreWithEmailDateSettings = Store & {
  settings: Store["settings"];
};

interface Customer {
  firstName: string;
  lastName: string;
  email: string;
}

/**
 * The currency of a reservation's amounts: its own, frozen when it was created, else
 * the store's (contract Q4). A store may have changed currency since.
 */
const currencyOf = (store: Store, reservation: { currency?: string | null }) =>
  currencyOfReservation(reservation.currency ?? null, store.settings ?? null);

/** What a partial return's receipt states: what came back, what is still out, until when. */
export interface PartialReturnDetails {
  returnedAt: Date;
  returned: Array<{ name: string; quantity: number; units: string[] }>;
  stillOut: Array<{ name: string; quantity: number }>;
  endDate: Date;
  depositHeld: boolean;
}

interface ReservationItem {
  name: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  /** Absolute (`getEmailItemImageUrl`); the email shows the row without it. */
  imageUrl?: string | null;
}

// Log email in database
export async function logEmail({
  id,
  storeId,
  reservationId,
  customerId,
  to,
  subject,
  templateType,
  status,
  messageId,
  error,
}: {
  /**
   * The row's id, when the caller keys its record of a delivery on it (an
   * outbox row's id): a run after a lost outcome then finds it
   * (`isEmailDelivered`). Random otherwise.
   */
  id?: string;
  storeId: string;
  reservationId?: string;
  customerId?: string;
  to: string;
  subject: string;
  templateType: string;
  status: "sent" | "failed";
  messageId?: string;
  error?: string;
}) {
  try {
    await db.insert(emailLogs).values({
      ...(id && { id }),
      storeId,
      reservationId: reservationId || null,
      customerId: customerId || null,
      to,
      subject,
      templateType,
      status,
      messageId: messageId || null,
      error: error || null,
    });
  } catch (e) {
    console.error("Failed to log email:", e);
  }
}

/** Whether the e-mail whose `sent` log row has this id went out (`logEmail`'s `id`). */
export async function isEmailDelivered(id: string): Promise<boolean> {
  const [row] = await db
    .select({ id: emailLogs.id })
    .from(emailLogs)
    .where(and(eq(emailLogs.id, id), eq(emailLogs.status, "sent")))
    .limit(1);
  return Boolean(row);
}

// Verification Code Email
export async function sendVerificationCodeEmail({
  to,
  store,
  code,
  locale = "fr",
}: {
  to: string;
  store: Store;
  code: string;
  locale?: EmailLocale;
}) {
  const t = getEmailTranslations(locale);
  const subject = `${t.verificationCode.subject.replace("{code}", code)} - ${store.name}`;
  const logo = await resolveEmailLogo(getLogoForLightBackground(store));
  const html = await render(
    VerificationCodeEmail({
      storeName: store.name,
      logoUrl: logo.url,
      primaryColor: store.theme?.primaryColor || "#0066FF",
      storeEmail: store.email,
      storePhone: store.phone,
      code,
      locale,
    }),
  );

  try {
    const result = await sendEmail({
      to,
      subject,
      html,
      attachments: logo.attachments,
      fromName: store.name,
    });
    await logEmail({
      storeId: store.id,
      to,
      subject,
      templateType: "verification_code",
      status: "sent",
      messageId: result.messageId,
    });
    return { success: true };
  } catch (error) {
    await logEmail({
      storeId: store.id,
      to,
      subject,
      templateType: "verification_code",
      status: "failed",
      error: String(error),
    });
    throw error;
  }
}

// Reservation Confirmation Email
export async function sendReservationConfirmationEmail({
  to,
  store,
  customer,
  reservation,
  items,
  reservationUrl,
  documentAttachments = [],
  contractSignatureUrl,
  locale = "fr",
  logId,
}: {
  to: string;
  store: Store;
  customer: Customer;
  reservation: ReservationEmailDetails & {
    /** Frozen at creation; null or absent for a reservation older than its own currency. */
    currency?: string | null;
    id: string;
    number: string;
    startDate: Date;
    endDate: Date;
  };
  items: ReservationItem[];
  reservationUrl: string;
  documentAttachments?: EmailAttachment[];
  contractSignatureUrl?: string;
  locale?: EmailLocale;
  /** The id of the e-mail's `sent` log row (`logEmail`). */
  logId?: string;
}) {
  const t = getEmailTranslations(locale);
  const customContent = store.emailSettings?.confirmationContent;
  const subject = customContent?.subject
    ? customContent.subject.replace("{number}", reservation.number)
    : `${t.confirmReservation.subject.replace("{number}", reservation.number)} - ${store.name}`;

  const logo = await resolveEmailLogo(getLogoForLightBackground(store));
  const html = await render(
    ReservationConfirmationEmail({
      storeName: store.name,
      logoUrl: logo.url,
      primaryColor: store.theme?.primaryColor || "#0066FF",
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
      ...toReservationEmailProps(reservation),
      reservationUrl,
      contractSignatureUrl,
      customContent,
      locale,
      currency: currencyOf(store, reservation),
    }),
  );

  try {
    const result = await sendEmail({
      to,
      subject,
      html,
      attachments: [...logo.attachments, ...documentAttachments],
      fromName: store.name,
    });
    await logEmail({
      id: logId,
      storeId: store.id,
      reservationId: reservation.id,
      to,
      subject,
      templateType: "reservation_confirmation",
      status: "sent",
      messageId: result.messageId,
    });
    return { success: true };
  } catch (error) {
    await logEmail({
      storeId: store.id,
      reservationId: reservation.id,
      to,
      subject,
      templateType: "reservation_confirmation",
      status: "failed",
      error: String(error),
    });
    throw error;
  }
}

// Reservation Modified Email
export async function sendReservationModifiedEmail({
  to,
  store,
  customer,
  reservation,
  reservationUrl,
  previousPeriod,
  locale = "fr",
  logId,
}: {
  to: string;
  store: Store;
  customer: Customer;
  reservation: {
    id: string;
    number: string;
    startDate: Date;
    endDate: Date;
  };
  reservationUrl: string;
  previousPeriod?: {
    startDate: Date;
    endDate: Date;
  } | null;
  locale?: EmailLocale;
  /** The id of the e-mail's `sent` log row (`logEmail`). */
  logId?: string;
}) {
  const logo = await resolveEmailLogo(getLogoForLightBackground(store));
  const subject = `${getReservationModifiedEmailSubject(reservation.number, locale)} - ${store.name}`;
  const html = await render(
    ReservationModifiedEmail({
      storeName: store.name,
      logoUrl: logo.url,
      primaryColor: store.theme?.primaryColor || "#0066FF",
      storeAddress: store.address,
      storePhone: store.phone,
      storeEmail: store.email,
      storeTimezone: store.settings?.timezone,
      storeCountry: store.settings?.country,
      customerFirstName: customer.firstName,
      reservationNumber: reservation.number,
      previousStartDate: previousPeriod?.startDate,
      previousEndDate: previousPeriod?.endDate,
      startDate: reservation.startDate,
      endDate: reservation.endDate,
      reservationUrl,
      locale,
    }),
  );

  try {
    const result = await sendEmail({
      to,
      subject,
      html,
      attachments: logo.attachments,
      fromName: store.name,
    });
    await logEmail({
      id: logId,
      storeId: store.id,
      reservationId: reservation.id,
      to,
      subject,
      templateType: "reservation_modified",
      status: "sent",
      messageId: result.messageId,
    });
    return { success: true };
  } catch (error) {
    await logEmail({
      storeId: store.id,
      reservationId: reservation.id,
      to,
      subject,
      templateType: "reservation_modified",
      status: "failed",
      error: String(error),
    });
    throw error;
  }
}

// Request Received Email
export async function sendRequestReceivedEmail({
  to,
  store,
  customer,
  reservation,
  locale = "fr",
}: {
  to: string;
  store: Store;
  customer: Customer;
  reservation: {
    id: string;
    number: string;
    startDate: Date;
    endDate: Date;
  };
  locale?: EmailLocale;
}) {
  const t = getEmailTranslations(locale);
  const customContent = store.emailSettings?.requestReceivedContent;
  const subject = customContent?.subject
    ? customContent.subject.replace("{number}", reservation.number)
    : `${t.requestReceived.subject.replace("{number}", reservation.number)} - ${store.name}`;

  const logo = await resolveEmailLogo(getLogoForLightBackground(store));
  const html = await render(
    RequestReceivedEmail({
      storeName: store.name,
      logoUrl: logo.url,
      primaryColor: store.theme?.primaryColor || "#0066FF",
      storeEmail: store.email,
      storePhone: store.phone,
      storeAddress: store.address,
      storeTimezone: store.settings?.timezone,
      storeCountry: store.settings?.country,
      customerFirstName: customer.firstName,
      reservationNumber: reservation.number,
      startDate: reservation.startDate,
      endDate: reservation.endDate,
      customContent,
      locale,
    }),
  );

  try {
    const result = await sendEmail({
      to,
      subject,
      html,
      attachments: logo.attachments,
      fromName: store.name,
    });
    await logEmail({
      storeId: store.id,
      reservationId: reservation.id,
      to,
      subject,
      templateType: "request_received",
      status: "sent",
      messageId: result.messageId,
    });
    return { success: true };
  } catch (error) {
    await logEmail({
      storeId: store.id,
      reservationId: reservation.id,
      to,
      subject,
      templateType: "request_received",
      status: "failed",
      error: String(error),
    });
    throw error;
  }
}

// Request Accepted Email
export async function sendRequestAcceptedEmail({
  to,
  store,
  customer,
  reservation,
  items,
  reservationUrl,
  contractUrl,
  termsUrl,
  paymentUrl,
  locale = "fr",
}: {
  to: string;
  store: Store;
  customer: Customer;
  reservation: ReservationEmailDetails & {
    /** Frozen at creation; null or absent for a reservation older than its own currency. */
    currency?: string | null;
    id: string;
    number: string;
    startDate: Date;
    endDate: Date;
  };
  items: { name: string; quantity: number; totalPrice: number }[];
  reservationUrl: string;
  contractUrl: string;
  termsUrl?: string | null;
  paymentUrl?: string | null;
  locale?: EmailLocale;
}) {
  const t = getEmailTranslations(locale);
  const customContent = store.emailSettings?.requestAcceptedContent;
  const subject = customContent?.subject
    ? customContent.subject.replace("{number}", reservation.number)
    : `${t.requestAccepted.subject.replace("{number}", reservation.number)} - ${store.name}`;

  const logo = await resolveEmailLogo(getLogoForLightBackground(store));
  const html = await render(
    RequestAcceptedEmail({
      storeName: store.name,
      logoUrl: logo.url,
      primaryColor: store.theme?.primaryColor || "#0066FF",
      storeAddress: store.address,
      storeEmail: store.email,
      storePhone: store.phone,
      storeTimezone: store.settings?.timezone,
      storeCountry: store.settings?.country,
      customerFirstName: customer.firstName,
      reservationNumber: reservation.number,
      startDate: reservation.startDate,
      endDate: reservation.endDate,
      items,
      ...toReservationEmailProps(reservation),
      reservationUrl,
      contractUrl,
      termsUrl,
      paymentUrl,
      customContent,
      locale,
      currency: currencyOf(store, reservation),
    }),
  );

  try {
    const result = await sendEmail({
      to,
      subject,
      html,
      attachments: logo.attachments,
      fromName: store.name,
    });
    await logEmail({
      storeId: store.id,
      reservationId: reservation.id,
      to,
      subject,
      templateType: "request_accepted",
      status: "sent",
      messageId: result.messageId,
    });
    return { success: true };
  } catch (error) {
    await logEmail({
      storeId: store.id,
      reservationId: reservation.id,
      to,
      subject,
      templateType: "request_accepted",
      status: "failed",
      error: String(error),
    });
    throw error;
  }
}

// Request Rejected Email
export async function sendRequestRejectedEmail({
  to,
  store,
  customer,
  reservation,
  reason,
  locale = "fr",
}: {
  to: string;
  store: Store;
  customer: Customer;
  reservation: {
    id: string;
    number: string;
  };
  reason?: string | null;
  locale?: EmailLocale;
}) {
  const t = getEmailTranslations(locale);
  const customContent = store.emailSettings?.rejectionContent;
  const subject = customContent?.subject
    ? customContent.subject.replace("{number}", reservation.number)
    : `${t.requestRejected.subject.replace("{number}", reservation.number)} - ${store.name}`;

  const logo = await resolveEmailLogo(getLogoForLightBackground(store));
  const html = await render(
    RequestRejectedEmail({
      storeName: store.name,
      logoUrl: logo.url,
      primaryColor: store.theme?.primaryColor || "#0066FF",
      storeEmail: store.email,
      storePhone: store.phone,
      storeAddress: store.address,
      customerFirstName: customer.firstName,
      reservationNumber: reservation.number,
      reason,
      customContent,
      locale,
    }),
  );

  try {
    const result = await sendEmail({
      to,
      subject,
      html,
      attachments: logo.attachments,
      fromName: store.name,
    });
    await logEmail({
      storeId: store.id,
      reservationId: reservation.id,
      to,
      subject,
      templateType: "request_rejected",
      status: "sent",
      messageId: result.messageId,
    });
    return { success: true };
  } catch (error) {
    await logEmail({
      storeId: store.id,
      reservationId: reservation.id,
      to,
      subject,
      templateType: "request_rejected",
      status: "failed",
      error: String(error),
    });
    throw error;
  }
}

/**
 * Rendered message, before it is handed to a transport. Kept separate from the
 * `send*` helpers so the dashboard can preview exactly what will go out — one
 * renderer, no second copy of the wording to keep in sync.
 */
export interface RenderedEmail {
  subject: string;
  html: string;
  attachments: EmailAttachment[];
}

interface ReminderPickupEmailParams {
  store: Store;
  customer: Customer;
  /** With where its legs happen: the reminder names the pickup's place. */
  reservation: ReservationEmailPlacesSource & {
    id: string;
    number: string;
    startDate: Date;
  };
  reservationUrl: string;
  /** Set while the customer has not signed the contract: the reminder asks them to. */
  contractSignatureUrl?: string;
  additionalMessage?: string | null;
  locale?: EmailLocale;
}

export async function renderReminderPickupEmail({
  store,
  customer,
  reservation,
  reservationUrl,
  contractSignatureUrl,
  additionalMessage,
  locale = "fr",
}: ReminderPickupEmailParams): Promise<RenderedEmail> {
  const logo = await resolveEmailLogo(getLogoForLightBackground(store));
  const { subject, element } = composeReminderPickupEmail({
    store,
    customer,
    reservation,
    reservationUrl,
    contractSignatureUrl,
    additionalMessage,
    locale,
    logoUrl: logo.url,
  });

  return { subject, html: await render(element), attachments: logo.attachments };
}

// Reminder Pickup Email
export async function sendReminderPickupEmail({
  to,
  store,
  customer,
  reservation,
  reservationUrl,
  contractSignatureUrl,
  additionalMessage,
  locale = "fr",
}: ReminderPickupEmailParams & { to: string }) {
  const { subject, html, attachments } = await renderReminderPickupEmail({
    store,
    customer,
    reservation,
    reservationUrl,
    contractSignatureUrl,
    additionalMessage,
    locale,
  });

  try {
    const result = await sendEmail({ to, subject, html, attachments, fromName: store.name });
    await logEmail({
      storeId: store.id,
      reservationId: reservation.id,
      to,
      subject,
      templateType: "reminder_pickup",
      status: "sent",
      messageId: result.messageId,
    });
    return { success: true };
  } catch (error) {
    await logEmail({
      storeId: store.id,
      reservationId: reservation.id,
      to,
      subject,
      templateType: "reminder_pickup",
      status: "failed",
      error: String(error),
    });
    throw error;
  }
}

interface ReminderReturnEmailParams {
  store: Store;
  customer: Customer;
  /** With where its legs happen: the reminder names the return's place. */
  reservation: ReservationEmailPlacesSource & {
    id: string;
    number: string;
    endDate: Date;
  };
  additionalMessage?: string | null;
  locale?: EmailLocale;
}

export async function renderReminderReturnEmail({
  store,
  customer,
  reservation,
  additionalMessage,
  locale = "fr",
}: ReminderReturnEmailParams): Promise<RenderedEmail> {
  const logo = await resolveEmailLogo(getLogoForLightBackground(store));
  const { subject, element } = composeReminderReturnEmail({
    store,
    customer,
    reservation,
    additionalMessage,
    locale,
    logoUrl: logo.url,
  });

  return { subject, html: await render(element), attachments: logo.attachments };
}

// Reminder Return Email
export async function sendReminderReturnEmail({
  to,
  store,
  customer,
  reservation,
  additionalMessage,
  locale = "fr",
}: ReminderReturnEmailParams & { to: string }) {
  const { subject, html, attachments } = await renderReminderReturnEmail({
    store,
    customer,
    reservation,
    additionalMessage,
    locale,
  });

  try {
    const result = await sendEmail({ to, subject, html, attachments, fromName: store.name });
    await logEmail({
      storeId: store.id,
      reservationId: reservation.id,
      to,
      subject,
      templateType: "reminder_return",
      status: "sent",
      messageId: result.messageId,
    });
    return { success: true };
  } catch (error) {
    await logEmail({
      storeId: store.id,
      reservationId: reservation.id,
      to,
      subject,
      templateType: "reminder_return",
      status: "failed",
      error: String(error),
    });
    throw error;
  }
}

// Reminder Pickup Email (admin / store owner)
export async function sendReminderPickupAdminEmail({
  to,
  store,
  customer,
  reservation,
  dashboardUrl,
  locale = "fr",
}: {
  to: string;
  store: Store;
  customer: { firstName: string; lastName: string; email: string; phone?: string | null };
  /** With where its legs happen: the reminder names the leg's place. */
  reservation: ReservationEmailPlacesSource & {
    /** Frozen at creation; null or absent for a reservation older than its own currency. */
    currency?: string | null;
    id: string;
    number: string;
    startDate: Date;
    totalAmount: number;
  };
  dashboardUrl: string;
  locale?: EmailLocale;
}) {
  const t = getEmailTranslations(locale);
  const subject = t.reminderPickupAdmin.subject.replace("{number}", reservation.number);
  const html = await render(
    ReminderPickupAdminEmail({
      ...toReservationEmailPlacesSource(reservation),
      storeName: store.name,
      storeTimezone: store.settings?.timezone,
      storeCountry: store.settings?.country,
      customerFirstName: customer.firstName,
      customerLastName: customer.lastName,
      customerEmail: customer.email,
      customerPhone: customer.phone,
      reservationNumber: reservation.number,
      startDate: reservation.startDate,
      total: reservation.totalAmount,
      dashboardUrl,
      currency: currencyOf(store, reservation),
      locale,
    }),
  );

  try {
    const result = await sendEmail({
      to,
      subject,
      html,
      fromName: store.name,
    });
    await logEmail({
      storeId: store.id,
      reservationId: reservation.id,
      to,
      subject,
      templateType: "reminder_pickup_admin",
      status: "sent",
      messageId: result.messageId,
    });
    return { success: true };
  } catch (error) {
    await logEmail({
      storeId: store.id,
      reservationId: reservation.id,
      to,
      subject,
      templateType: "reminder_pickup_admin",
      status: "failed",
      error: String(error),
    });
    throw error;
  }
}

// Reminder Return Email (admin / store owner)
export async function sendReminderReturnAdminEmail({
  to,
  store,
  customer,
  reservation,
  dashboardUrl,
  locale = "fr",
}: {
  to: string;
  store: Store;
  customer: { firstName: string; lastName: string; email: string; phone?: string | null };
  /** With where its legs happen: the reminder names the leg's place. */
  reservation: ReservationEmailPlacesSource & {
    /** Frozen at creation; null or absent for a reservation older than its own currency. */
    currency?: string | null;
    id: string;
    number: string;
    endDate: Date;
    totalAmount: number;
  };
  dashboardUrl: string;
  locale?: EmailLocale;
}) {
  const t = getEmailTranslations(locale);
  const subject = t.reminderReturnAdmin.subject.replace("{number}", reservation.number);
  const html = await render(
    ReminderReturnAdminEmail({
      ...toReservationEmailPlacesSource(reservation),
      storeName: store.name,
      storeTimezone: store.settings?.timezone,
      storeCountry: store.settings?.country,
      customerFirstName: customer.firstName,
      customerLastName: customer.lastName,
      customerEmail: customer.email,
      customerPhone: customer.phone,
      reservationNumber: reservation.number,
      endDate: reservation.endDate,
      total: reservation.totalAmount,
      dashboardUrl,
      currency: currencyOf(store, reservation),
      locale,
    }),
  );

  try {
    const result = await sendEmail({
      to,
      subject,
      html,
      fromName: store.name,
    });
    await logEmail({
      storeId: store.id,
      reservationId: reservation.id,
      to,
      subject,
      templateType: "reminder_return_admin",
      status: "sent",
      messageId: result.messageId,
    });
    return { success: true };
  } catch (error) {
    await logEmail({
      storeId: store.id,
      reservationId: reservation.id,
      to,
      subject,
      templateType: "reminder_return_admin",
      status: "failed",
      error: String(error),
    });
    throw error;
  }
}

// Daily Reminder Digest (admin / store owner)
export async function sendReminderDigestAdminEmail({
  to,
  store,
  dateLabel,
  pickups,
  returns,
  dashboardUrl,
  locale = "fr",
}: {
  to: string;
  store: Store;
  dateLabel: string;
  pickups: DigestEntry[];
  returns: DigestEntry[];
  dashboardUrl: string;
  locale?: EmailLocale;
}) {
  const t = getEmailTranslations(locale);
  const subject = t.reminderDigestAdmin.subject.replace("{date}", dateLabel);
  const html = await render(
    ReminderDigestAdminEmail({
      storeName: store.name,
      dateLabel,
      pickups,
      returns,
      dashboardUrl,
      locale,
    }),
  );

  try {
    const result = await sendEmail({
      to,
      subject,
      html,
      fromName: store.name,
    });
    await logEmail({
      storeId: store.id,
      to,
      subject,
      templateType: "reminder_digest_admin",
      status: "sent",
      messageId: result.messageId,
    });
    return { success: true };
  } catch (error) {
    await logEmail({
      storeId: store.id,
      to,
      subject,
      templateType: "reminder_digest_admin",
      status: "failed",
      error: String(error),
    });
    throw error;
  }
}

// New Request Notification to Landlord
export async function sendNewRequestLandlordEmail({
  to,
  store,
  customer,
  reservation,
  dashboardUrl,
  locale = "fr",
}: {
  to: string;
  store: StoreWithEmailDateSettings;
  customer: Customer;
  reservation: {
    /** Frozen at creation; null or absent for a reservation older than its own currency. */
    currency?: string | null;
    id: string;
    number: string;
    startDate: Date;
    endDate: Date;
    totalAmount: number;
    customerNotes?: string | null;
  };
  dashboardUrl: string;
  locale?: EmailLocale;
}) {
  const t = getEmailTranslations(locale);
  const subject = t.newRequestLandlord.subject.replace("{number}", reservation.number);
  const html = await render(
    NewRequestLandlordEmail({
      storeName: store.name,
      customerFirstName: customer.firstName,
      customerLastName: customer.lastName,
      customerEmail: customer.email,
      reservationNumber: reservation.number,
      startDate: reservation.startDate,
      endDate: reservation.endDate,
      total: reservation.totalAmount,
      customerNotes: reservation.customerNotes,
      dashboardUrl,
      locale,
      currency: currencyOf(store, reservation),
      storeTimezone: store.settings?.timezone,
      storeCountryCode: store.settings?.country,
    }),
  );

  try {
    const result = await sendEmail({
      to,
      subject,
      html,
      fromName: store.name,
    });
    await logEmail({
      storeId: store.id,
      reservationId: reservation.id,
      to,
      subject,
      templateType: "new_request_landlord",
      status: "sent",
      messageId: result.messageId,
    });
    return { success: true };
  } catch (error) {
    await logEmail({
      storeId: store.id,
      reservationId: reservation.id,
      to,
      subject,
      templateType: "new_request_landlord",
      status: "failed",
      error: String(error),
    });
    throw error;
  }
}

// A reservation's payment went through, failed or was disputed: to the store owner.
export async function sendPaymentAdminEmail({
  to,
  kind,
  store,
  customer,
  reservation,
  amount,
  amountCurrency,
  reservationCurrency,
  dashboardUrl,
  locale = "fr",
}: {
  to: string;
  kind: PaymentAdminEmailKind;
  store: StoreWithEmailDateSettings;
  customer?: Customer | null;
  reservation: {
    id: string;
    number: string;
    startDate: Date;
    endDate: Date;
    totalAmount: number;
  };
  amount: number;
  /** The payment's own currency; the reservation's when absent. */
  amountCurrency?: string;
  /** The reservation's currency; the store's when absent. */
  reservationCurrency?: string;
  dashboardUrl: string;
  locale?: EmailLocale;
}) {
  const subject = getPaymentAdminEmailSubject(kind, reservation.number, locale);
  const currency = reservationCurrency || store.settings?.currency || "EUR";
  const html = await render(
    PaymentAdminEmail({
      kind,
      storeName: store.name,
      customer,
      reservationNumber: reservation.number,
      startDate: reservation.startDate,
      endDate: reservation.endDate,
      amount,
      reservationTotal: reservation.totalAmount,
      dashboardUrl,
      locale,
      currency,
      amountCurrency: amountCurrency || currency,
      storeTimezone: store.settings?.timezone,
      storeCountryCode: store.settings?.country,
    }),
  );
  const templateType = `payment_${kind}_admin`;

  try {
    const result = await sendEmail({ to, subject, html, fromName: store.name });
    await logEmail({
      storeId: store.id,
      reservationId: reservation.id,
      to,
      subject,
      templateType,
      status: "sent",
      messageId: result.messageId,
    });
    return { success: true };
  } catch (error) {
    await logEmail({
      storeId: store.id,
      reservationId: reservation.id,
      to,
      subject,
      templateType,
      status: "failed",
      error: String(error),
    });
    throw error;
  }
}

// The customer confirmed or cancelled a reservation: to the store owner.
export async function sendStatusChangeAdminEmail({
  to,
  kind,
  store,
  customer,
  reservation,
  reservationCurrency,
  dashboardUrl,
  locale = "fr",
}: {
  to: string;
  kind: StatusChangeAdminEmailKind;
  store: StoreWithEmailDateSettings;
  customer?: Customer | null;
  reservation: {
    id: string;
    number: string;
    startDate: Date;
    endDate: Date;
    totalAmount: number;
  };
  /** The reservation's currency; the store's when absent. */
  reservationCurrency?: string;
  dashboardUrl: string;
  locale?: EmailLocale;
}) {
  const subject = getStatusChangeAdminEmailSubject(kind, reservation.number, locale);
  const html = await render(
    StatusChangeAdminEmail({
      kind,
      storeName: store.name,
      customer,
      reservationNumber: reservation.number,
      startDate: reservation.startDate,
      endDate: reservation.endDate,
      reservationTotal: reservation.totalAmount,
      dashboardUrl,
      locale,
      currency: reservationCurrency || store.settings?.currency || "EUR",
      storeTimezone: store.settings?.timezone,
      storeCountryCode: store.settings?.country,
    }),
  );
  const templateType = `reservation_${kind}_admin`;

  try {
    const result = await sendEmail({ to, subject, html, fromName: store.name });
    await logEmail({
      storeId: store.id,
      reservationId: reservation.id,
      to,
      subject,
      templateType,
      status: "sent",
      messageId: result.messageId,
    });
    return { success: true };
  } catch (error) {
    await logEmail({
      storeId: store.id,
      reservationId: reservation.id,
      to,
      subject,
      templateType,
      status: "failed",
      error: String(error),
    });
    throw error;
  }
}

// Phone callback request to the store owner (AI voice agent couldn't finish)
export async function sendPhoneCallbackLandlordEmail({
  to,
  storeId,
  storeName,
  callerPhone,
  message,
  conversationUrl,
  locale = "fr",
}: {
  to: string;
  storeId: string;
  storeName: string;
  callerPhone: string;
  message: string;
  conversationUrl: string;
  locale?: EmailLocale;
}) {
  const t = getEmailTranslations(locale);
  const subject = t.phoneCallbackLandlord.subject.replace("{store}", storeName);
  const html = await render(
    PhoneCallbackLandlordEmail({
      storeName,
      callerPhone,
      message,
      conversationUrl,
      locale,
    }),
  );

  try {
    const result = await sendEmail({ to, subject, html, fromName: storeName });
    await logEmail({
      storeId,
      to,
      subject,
      templateType: "phone_callback_landlord",
      status: "sent",
      messageId: result.messageId,
    });
    return { success: true };
  } catch (error) {
    await logEmail({
      storeId,
      to,
      subject,
      templateType: "phone_callback_landlord",
      status: "failed",
      error: String(error),
    });
    throw error;
  }
}

// Storefront contact form: the visitor's message forwarded to the store
export async function sendContactMessageEmail({
  to,
  storeId,
  storeName,
  senderName,
  senderEmail,
  senderPhone,
  message,
  locale = "fr",
}: {
  to: string;
  storeId: string;
  storeName: string;
  senderName: string;
  senderEmail: string;
  senderPhone: string | null;
  message: string;
  locale?: EmailLocale;
}) {
  const t = getEmailTranslations(locale);
  const subject = t.contactMessage.subject
    .replace("{name}", senderName)
    .replace("{store}", storeName);
  const html = await render(
    ContactMessageEmail({
      storeName,
      senderName,
      senderEmail,
      senderPhone,
      message,
      locale,
    }),
  );

  try {
    const result = await sendEmail({
      to,
      subject,
      html,
      fromName: storeName,
      replyTo: senderEmail,
    });
    await logEmail({
      storeId,
      to,
      subject,
      templateType: "contact_message",
      status: "sent",
      messageId: result.messageId,
    });
    return { success: true };
  } catch (error) {
    await logEmail({
      storeId,
      to,
      subject,
      templateType: "contact_message",
      status: "failed",
      error: String(error),
    });
    throw error;
  }
}

// Voice-number rental notice (renewal warning / failure / number released)
export async function sendVoiceNumberBillingEmail({
  variant,
  to,
  storeId,
  storeName,
  e164,
  credits,
  deadline,
  locale = "fr",
}: {
  variant: "warning" | "failed" | "released";
  to: string;
  storeId: string;
  storeName: string;
  e164: string;
  credits: number;
  deadline?: Date | null;
  locale?: EmailLocale;
}) {
  const t = getEmailTranslations(locale);
  const subject = t.voiceNumberBilling[variant].subject.replace("{number}", e164);
  const deadlineText = deadline
    ? new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(deadline)
    : null;
  const html = await render(
    VoiceNumberBillingEmail({
      variant,
      storeName,
      e164,
      credits,
      deadlineText,
      ctaUrl: `${env.NEXT_PUBLIC_APP_URL}/dashboard/ai-assistant/voice`,
      locale,
    }),
  );

  try {
    const result = await sendEmail({ to, subject, html, fromName: "Louez.io" });
    await logEmail({
      storeId,
      to,
      subject,
      templateType: `voice_number_${variant}`,
      status: "sent",
      messageId: result.messageId,
    });
    return { success: true };
  } catch (error) {
    await logEmail({
      storeId,
      to,
      subject,
      templateType: `voice_number_${variant}`,
      status: "failed",
      error: String(error),
    });
    throw error;
  }
}

// Balance limit email: the store's unpaid balance with Louez nears or reaches its limit
export async function sendBalanceLimitEmail({
  variant,
  to,
  storeId,
  storeName,
  balance,
  limit,
  ctaUrl,
  locale = "fr",
}: {
  variant: "near" | "reached";
  to: string;
  storeId: string;
  storeName: string;
  balance: string;
  limit: string | null;
  ctaUrl: string;
  locale?: EmailLocale;
}) {
  const t = getEmailTranslations(locale);
  const subject = t.balanceLimit[variant].subject.replace("{storeName}", storeName);
  const html = await render(
    BalanceLimitEmail({
      variant,
      storeName,
      balance,
      limit,
      ctaUrl,
      locale,
    }),
  );

  try {
    const result = await sendEmail({ to, subject, html, fromName: "Louez.io" });
    await logEmail({
      storeId,
      to,
      subject,
      templateType: `balance_limit_${variant}`,
      status: "sent",
      messageId: result.messageId,
    });
    return { success: true };
  } catch (error) {
    await logEmail({
      storeId,
      to,
      subject,
      templateType: `balance_limit_${variant}`,
      status: "failed",
      error: String(error),
    });
    throw error;
  }
}

// Plan offer email: a Louez plan would have cost the store less than what it paid Louez
// in a month (lib/billing/plan-offer.ts). Sent once per store, from an outbox row whose
// id keys the log row, so a retry after a lost outcome sends nothing again.
export async function sendPlanOfferEmail({
  id,
  to,
  storeId,
  storeName,
  plan,
  source,
  period,
  month,
  paid,
  price,
  priceWithVat,
  savings,
  ctaUrl,
  locale = "fr",
}: {
  id: string;
  to: string;
  storeId: string;
  storeName: string;
  plan: string;
  source: "legacy" | "service";
  period: "current" | "previous";
  month: string;
  paid: string;
  price: string;
  priceWithVat: string | null;
  savings: string;
  ctaUrl: string;
  locale?: EmailLocale;
}) {
  const t = getEmailTranslations(locale);
  const subject = (period === "current" ? t.planOffer.subjectCurrent : t.planOffer.subjectPrevious)
    .replace("{storeName}", storeName)
    .replace("{plan}", plan);
  const html = await render(
    PlanOfferEmail({
      storeName,
      plan,
      source,
      period,
      month,
      paid,
      price,
      priceWithVat,
      savings,
      ctaUrl,
      locale,
    }),
  );

  try {
    const result = await sendEmail({ to, subject, html, fromName: "Louez.io" });
    await logEmail({
      id,
      storeId,
      to,
      subject,
      templateType: "plan_offer",
      status: "sent",
      messageId: result.messageId,
    });
    return { success: true };
  } catch (error) {
    await logEmail({
      storeId,
      to,
      subject,
      templateType: "plan_offer",
      status: "failed",
      error: String(error),
    });
    throw error;
  }
}

// The owner's e-mail once the store moved to a Stripe account of its own
// (lib/stores/stripe-account-migration-effects.ts). Sent once per switch, from an outbox
// row whose id keys the log row, so a retry after a lost outcome sends nothing again.
export async function sendStripeAccountMigratedEmail({
  id,
  to,
  storeId,
  storeName,
  payoutsEnabled,
  ctaUrl,
  locale = "fr",
}: {
  id: string;
  to: string;
  storeId: string;
  storeName: string;
  payoutsEnabled: boolean;
  ctaUrl: string;
  locale?: EmailLocale;
}) {
  const subject = getEmailTranslations(locale).stripeAccountMigrated.subject.replace(
    "{storeName}",
    storeName,
  );
  const html = await render(
    StripeAccountMigratedEmail({
      storeName,
      payoutsEnabled,
      ctaUrl,
      locale,
    }),
  );

  try {
    const result = await sendEmail({ to, subject, html });
    await logEmail({
      id,
      storeId,
      to,
      subject,
      templateType: "stripe_account_migrated",
      status: "sent",
      messageId: result.messageId,
    });
    return { success: true };
  } catch (error) {
    await logEmail({
      storeId,
      to,
      subject,
      templateType: "stripe_account_migrated",
      status: "failed",
      error: String(error),
    });
    throw error;
  }
}

// Team Invitation Email
export async function sendTeamInvitationEmail({
  to,
  storeName,
  storeLogoUrl,
  inviterName,
  invitationUrl,
  locale = "fr",
}: {
  to: string;
  storeName: string;
  storeLogoUrl?: string | null;
  inviterName: string;
  invitationUrl: string;
  locale?: EmailLocale;
}) {
  const t = getEmailTranslations(locale);
  const subject = t.teamInvitation.subject
    .replace("{inviterName}", inviterName)
    .replace("{storeName}", storeName);
  const logo = await resolveEmailLogo(storeLogoUrl);
  const html = await render(
    TeamInvitationEmail({
      storeName,
      storeLogoUrl: logo.url,
      inviterName,
      invitationUrl,
      locale,
    }),
  );

  try {
    const result = await sendEmail({
      to,
      subject,
      html,
      attachments: logo.attachments,
      fromName: storeName,
    });
    return { success: true, messageId: result.messageId };
  } catch (error) {
    console.error("Failed to send team invitation email:", error);
    throw error;
  }
}

// Referral Reward unlocked (sent to a Referrer when a referral reaches the Qualifying Event)
export async function sendRewardUnlockedEmail({
  to,
  storeName,
  storeLogoUrl,
  primaryColor,
  referredStoreName,
  kind,
  freeReservations,
  rewardValue,
  ctaUrl,
  locale = "fr",
}: {
  to: string;
  storeName: string;
  storeLogoUrl?: string | null;
  primaryColor?: string;
  referredStoreName: string;
  kind: "free_reservations" | "invoice_credit";
  freeReservations: number;
  rewardValue: string;
  ctaUrl: string;
  locale?: EmailLocale;
}) {
  const t = getEmailTranslations(locale);
  const subjectLine =
    kind === "invoice_credit" ? t.rewardUnlocked.subjectCredit : t.rewardUnlocked.subject;
  const subject = `${subjectLine} - ${storeName}`;
  const logo = await resolveEmailLogo(storeLogoUrl);
  const html = await render(
    RewardUnlockedEmail({
      storeName,
      storeLogoUrl: logo.url,
      primaryColor,
      referredStoreName,
      kind,
      freeReservations,
      rewardValue,
      ctaUrl,
      locale,
    }),
  );

  try {
    const result = await sendEmail({
      to,
      subject,
      html,
      attachments: logo.attachments,
      fromName: storeName,
    });
    return { success: true, messageId: result.messageId };
  } catch (error) {
    console.error("Failed to send reward unlocked email:", error);
    throw error;
  }
}

// Instant Access Email (for sending access links to customers)
interface InstantAccessEmailParams {
  store: Store;
  customer: Customer;
  reservation: {
    id: string;
    number: string;
    startDate: Date;
    endDate: Date;
    totalAmount: number;
    /** Frozen at creation; null or absent for a reservation older than its own currency. */
    currency?: string | null;
  };
  items: { name: string; quantity: number; totalPrice: number }[];
  accessUrl: string;
  showPaymentCta: boolean;
  additionalMessage?: string | null;
  locale?: EmailLocale;
}

export async function renderInstantAccessEmail({
  store,
  customer,
  reservation,
  items,
  accessUrl,
  showPaymentCta,
  additionalMessage,
  locale = "fr",
}: InstantAccessEmailParams): Promise<RenderedEmail> {
  const logo = await resolveEmailLogo(getLogoForLightBackground(store));
  const { subject, element } = composeInstantAccessEmail({
    store,
    customer,
    reservation: {
      number: reservation.number,
      startDate: reservation.startDate,
      endDate: reservation.endDate,
      totalAmount: reservation.totalAmount,
      currency: reservation.currency,
    },
    items,
    accessUrl,
    showPaymentCta,
    additionalMessage,
    locale,
    logoUrl: logo.url,
  });

  return { subject, html: await render(element), attachments: logo.attachments };
}

export async function sendInstantAccessEmail({
  to,
  store,
  customer,
  reservation,
  items,
  accessUrl,
  showPaymentCta,
  additionalMessage,
  locale = "fr",
}: InstantAccessEmailParams & { to: string }) {
  const { subject, html, attachments } = await renderInstantAccessEmail({
    store,
    customer,
    reservation,
    items,
    accessUrl,
    showPaymentCta,
    additionalMessage,
    locale,
  });

  try {
    const result = await sendEmail({ to, subject, html, attachments, fromName: store.name });
    await logEmail({
      storeId: store.id,
      reservationId: reservation.id,
      to,
      subject,
      templateType: "instant_access",
      status: "sent",
      messageId: result.messageId,
    });
    return { success: true };
  } catch (error) {
    await logEmail({
      storeId: store.id,
      reservationId: reservation.id,
      to,
      subject,
      templateType: "instant_access",
      status: "failed",
      error: String(error),
    });
    throw error;
  }
}

// Thank You Review Email
export async function sendThankYouReviewEmail({
  to,
  store,
  customer,
  reservation,
  reviewUrl,
  customContent,
  locale = "fr",
}: {
  to: string;
  store: {
    id: string;
    name: string;
    logoUrl?: string | null;
    darkLogoUrl?: string | null;
    email?: string | null;
    phone?: string | null;
    address?: string | null;
    theme?: { mode?: "light" | "dark"; primaryColor?: string } | null;
    settings?: {
      country?: string;
      timezone?: string;
    } | null;
  };
  customer: { firstName: string };
  reservation: {
    id: string;
    number: string;
    startDate: Date;
    endDate: Date;
  };
  reviewUrl: string;
  /** The store's template for this email: its subject and its message. */
  customContent?: EmailCustomContent;
  locale?: EmailLocale;
}) {
  const t = getEmailTranslations(locale);
  const defaultSubject = `${t.thankYouReview.subject} - ${store.name}`;
  const subject = customContent?.subject
    ? customContent.subject.replace("{number}", reservation.number)
    : defaultSubject;

  const logo = await resolveEmailLogo(getLogoForLightBackground(store));
  const html = await render(
    ThankYouReviewEmail({
      storeName: store.name,
      logoUrl: logo.url,
      primaryColor: store.theme?.primaryColor || "#0066FF",
      storeAddress: store.address,
      storePhone: store.phone,
      storeEmail: store.email,
      storeTimezone: store.settings?.timezone,
      storeCountry: store.settings?.country,
      customerFirstName: customer.firstName,
      reservationNumber: reservation.number,
      startDate: reservation.startDate,
      endDate: reservation.endDate,
      reviewUrl,
      customContent,
      locale,
    }),
  );

  try {
    const result = await sendEmail({
      to,
      subject,
      html,
      attachments: logo.attachments,
      fromName: store.name,
    });
    await logEmail({
      storeId: store.id,
      reservationId: reservation.id,
      to,
      subject,
      templateType: "thank_you_review",
      status: "sent",
      messageId: result.messageId,
    });
    return { success: true };
  } catch (error) {
    await logEmail({
      storeId: store.id,
      reservationId: reservation.id,
      to,
      subject,
      templateType: "thank_you_review",
      status: "failed",
      error: String(error),
    });
    throw error;
  }
}

// Reservation Cancelled Email
/** The store cancelled the reservation: the customer hears of it (never of a refund). */
export async function sendReservationCancelledEmail({
  to,
  store,
  customer,
  reservation,
  items,
  storefrontUrl,
  customContent,
  locale = "fr",
}: {
  to: string;
  store: Store;
  customer: Customer;
  reservation: {
    id: string;
    number: string;
    startDate: Date;
    endDate: Date;
  };
  items: Array<{ name: string; quantity: number }>;
  storefrontUrl?: string;
  /** The store's own subject, greeting and message (notification settings). */
  customContent?: EmailCustomContent;
  locale?: EmailLocale;
}) {
  const t = getEmailTranslations(locale);
  const subject = customContent?.subject
    ? customContent.subject.replace("{number}", reservation.number)
    : `${t.reservationCancelled.subject.replace("{number}", reservation.number)} - ${store.name}`;

  const logo = await resolveEmailLogo(getLogoForLightBackground(store));
  const html = await render(
    ReservationCancelledEmail({
      storeName: store.name,
      logoUrl: logo.url,
      primaryColor: store.theme?.primaryColor || "#0066FF",
      storeAddress: store.address,
      storeEmail: store.email,
      storePhone: store.phone,
      storeTimezone: store.settings?.timezone,
      storeCountry: store.settings?.country,
      customerFirstName: customer.firstName,
      reservationNumber: reservation.number,
      startDate: reservation.startDate,
      endDate: reservation.endDate,
      items,
      storefrontUrl,
      customContent,
      locale,
    }),
  );

  try {
    const result = await sendEmail({
      to,
      subject,
      html,
      attachments: logo.attachments,
      fromName: store.name,
    });
    await logEmail({
      storeId: store.id,
      reservationId: reservation.id,
      to,
      subject,
      templateType: "reservation_cancelled",
      status: "sent",
      messageId: result.messageId,
    });
    return { success: true };
  } catch (error) {
    await logEmail({
      storeId: store.id,
      reservationId: reservation.id,
      to,
      subject,
      templateType: "reservation_cancelled",
      status: "failed",
      error: String(error),
    });
    throw error;
  }
}

// Partial Return Email
/**
 * Part of the items came back during the rental: the customer's receipt of
 * what came back, what is still out and until when.
 */
export async function sendPartialReturnEmail({
  to,
  store,
  customer,
  reservation,
  partialReturn,
  customContent,
  locale = "fr",
  logId,
}: {
  to: string;
  store: Store;
  customer: Customer;
  reservation: { id: string; number: string };
  partialReturn: PartialReturnDetails;
  /** The store's own subject, greeting and message (notification settings). */
  customContent?: EmailCustomContent;
  locale?: EmailLocale;
  /** The id of the e-mail's `sent` log row (`logEmail`). */
  logId?: string;
}) {
  const subject = customContent?.subject
    ? customContent.subject.replace("{number}", reservation.number)
    : getPartialReturnEmailSubject(locale, reservation.number, store.name);

  const logo = await resolveEmailLogo(getLogoForLightBackground(store));
  const html = await render(
    PartialReturnEmail({
      storeName: store.name,
      logoUrl: logo.url,
      primaryColor: store.theme?.primaryColor || "#0066FF",
      storeAddress: store.address,
      storeEmail: store.email,
      storePhone: store.phone,
      storeTimezone: store.settings?.timezone,
      storeCountry: store.settings?.country,
      customerFirstName: customer.firstName,
      reservationNumber: reservation.number,
      ...partialReturn,
      customContent,
      locale,
    }),
  );

  try {
    const result = await sendEmail({
      to,
      subject,
      html,
      attachments: logo.attachments,
      fromName: store.name,
    });
    await logEmail({
      id: logId,
      storeId: store.id,
      reservationId: reservation.id,
      to,
      subject,
      templateType: "partial_return",
      status: "sent",
      messageId: result.messageId,
    });
    return { success: true };
  } catch (error) {
    await logEmail({
      storeId: store.id,
      reservationId: reservation.id,
      to,
      subject,
      templateType: "partial_return",
      status: "failed",
      error: String(error),
    });
    throw error;
  }
}

// Reservation Completed Email
export async function sendReservationCompletedEmail({
  to,
  store,
  customer,
  reservation,
  depositAmount,
  depositReturned,
  storefrontUrl,
  locale = "fr",
}: {
  to: string;
  store: Store;
  customer: Customer;
  reservation: {
    /** Frozen at creation; null or absent for a reservation older than its own currency. */
    currency?: string | null;
    id: string;
    number: string;
    startDate: Date;
    endDate: Date;
  };
  depositAmount?: number | null;
  depositReturned?: boolean;
  storefrontUrl?: string;
  locale?: EmailLocale;
}) {
  const t = getEmailTranslations(locale);
  const subject = `${t.reservationCompleted.subject.replace("{number}", reservation.number)} - ${store.name}`;

  const logo = await resolveEmailLogo(getLogoForLightBackground(store));
  const html = await render(
    ReservationCompletedEmail({
      storeName: store.name,
      logoUrl: logo.url,
      primaryColor: store.theme?.primaryColor || "#0066FF",
      storeAddress: store.address,
      storeEmail: store.email,
      storePhone: store.phone,
      storeTimezone: store.settings?.timezone,
      storeCountry: store.settings?.country,
      customerFirstName: customer.firstName,
      reservationNumber: reservation.number,
      startDate: reservation.startDate,
      endDate: reservation.endDate,
      depositAmount,
      depositReturned,
      storefrontUrl,
      locale,
      currency: currencyOf(store, reservation),
    }),
  );

  try {
    const result = await sendEmail({
      to,
      subject,
      html,
      attachments: logo.attachments,
      fromName: store.name,
    });
    await logEmail({
      storeId: store.id,
      reservationId: reservation.id,
      to,
      subject,
      templateType: "reservation_completed",
      status: "sent",
      messageId: result.messageId,
    });
    return { success: true };
  } catch (error) {
    await logEmail({
      storeId: store.id,
      reservationId: reservation.id,
      to,
      subject,
      templateType: "reservation_completed",
      status: "failed",
      error: String(error),
    });
    throw error;
  }
}

// Payment Confirmation Email
export async function sendPaymentConfirmationEmail({
  to,
  store,
  customer,
  reservation,
  paymentAmount,
  paymentDate,
  paymentMethod,
  reservationUrl,
  documentAttachments = [],
  contractSignatureUrl,
  locale = "fr",
}: {
  to: string;
  store: Store;
  customer: Customer;
  reservation: {
    /** Frozen at creation; null or absent for a reservation older than its own currency. */
    currency?: string | null;
    id: string;
    number: string;
  };
  paymentAmount: number;
  paymentDate: Date;
  paymentMethod?: string | null;
  reservationUrl?: string;
  documentAttachments?: EmailAttachment[];
  contractSignatureUrl?: string;
  locale?: EmailLocale;
}) {
  const t = getEmailTranslations(locale);
  const subject = `${t.paymentConfirmation.subject.replace("{number}", reservation.number)} - ${store.name}`;

  const logo = await resolveEmailLogo(getLogoForLightBackground(store));
  const html = await render(
    PaymentConfirmationEmail({
      storeName: store.name,
      logoUrl: logo.url,
      primaryColor: store.theme?.primaryColor || "#0066FF",
      storeAddress: store.address,
      storeEmail: store.email,
      storePhone: store.phone,
      storeTimezone: store.settings?.timezone,
      storeCountry: store.settings?.country,
      customerFirstName: customer.firstName,
      reservationNumber: reservation.number,
      paymentAmount,
      paymentDate,
      paymentMethod,
      reservationUrl,
      contractSignatureUrl,
      locale,
      currency: currencyOf(store, reservation),
    }),
  );

  try {
    const result = await sendEmail({
      to,
      subject,
      html,
      attachments: [...logo.attachments, ...documentAttachments],
      fromName: store.name,
    });
    await logEmail({
      storeId: store.id,
      reservationId: reservation.id,
      to,
      subject,
      templateType: "payment_confirmation",
      status: "sent",
      messageId: result.messageId,
    });
    return { success: true };
  } catch (error) {
    await logEmail({
      storeId: store.id,
      reservationId: reservation.id,
      to,
      subject,
      templateType: "payment_confirmation",
      status: "failed",
      error: String(error),
    });
    throw error;
  }
}

// Payment Failed Email, to the customer. Not sent today: kept for future off-session charges.
export async function sendPaymentFailedEmail({
  to,
  store,
  customer,
  reservation,
  paymentAmount,
  errorMessage,
  paymentUrl,
  locale = "fr",
}: {
  to: string;
  store: Store;
  customer: Customer;
  reservation: {
    /** Frozen at creation; null or absent for a reservation older than its own currency. */
    currency?: string | null;
    id: string;
    number: string;
  };
  paymentAmount: number;
  errorMessage?: string | null;
  paymentUrl?: string;
  locale?: EmailLocale;
}) {
  const t = getEmailTranslations(locale);
  const subject = `${t.paymentFailed.subject.replace("{number}", reservation.number)} - ${store.name}`;

  const logo = await resolveEmailLogo(getLogoForLightBackground(store));
  const html = await render(
    PaymentFailedEmail({
      storeName: store.name,
      logoUrl: logo.url,
      primaryColor: store.theme?.primaryColor || "#0066FF",
      storeAddress: store.address,
      storeEmail: store.email,
      storePhone: store.phone,
      customerFirstName: customer.firstName,
      reservationNumber: reservation.number,
      paymentAmount,
      errorMessage,
      paymentUrl,
      locale,
      currency: currencyOf(store, reservation),
    }),
  );

  try {
    const result = await sendEmail({
      to,
      subject,
      html,
      attachments: logo.attachments,
      fromName: store.name,
    });
    await logEmail({
      storeId: store.id,
      reservationId: reservation.id,
      to,
      subject,
      templateType: "payment_failed",
      status: "sent",
      messageId: result.messageId,
    });
    return { success: true };
  } catch (error) {
    await logEmail({
      storeId: store.id,
      reservationId: reservation.id,
      to,
      subject,
      templateType: "payment_failed",
      status: "failed",
      error: String(error),
    });
    throw error;
  }
}

// Payment Request Email (for requesting payment from dashboard)
export async function sendPaymentRequestEmail({
  to,
  store,
  customer,
  reservation,
  amount,
  description,
  paymentUrl,
  customMessage,
  customContent,
  locale = "fr",
}: {
  to: string;
  store: Store;
  customer: Customer;
  reservation: {
    /** Frozen at creation; null or absent for a reservation older than its own currency. */
    currency?: string | null;
    id: string;
    number: string;
  };
  amount: number;
  description: string;
  paymentUrl: string;
  customMessage?: string;
  /** The store's template for this email: its subject and its message. */
  customContent?: EmailCustomContent;
  locale?: EmailLocale;
}) {
  const t = getEmailTranslations(locale);
  const defaultSubject = `${t.paymentRequest.subject.replace("{number}", reservation.number)} - ${store.name}`;
  const subject = customContent?.subject
    ? customContent.subject.replace("{number}", reservation.number)
    : defaultSubject;

  const logo = await resolveEmailLogo(getLogoForLightBackground(store));
  const html = await render(
    PaymentRequestEmail({
      storeName: store.name,
      logoUrl: logo.url,
      primaryColor: store.theme?.primaryColor || "#0066FF",
      storeAddress: store.address,
      storeEmail: store.email,
      storePhone: store.phone,
      customerFirstName: customer.firstName,
      reservationNumber: reservation.number,
      amount,
      description,
      paymentUrl,
      customMessage,
      customContent,
      locale,
      currency: currencyOf(store, reservation),
    }),
  );

  try {
    const result = await sendEmail({
      to,
      subject,
      html,
      attachments: logo.attachments,
      fromName: store.name,
    });
    await logEmail({
      storeId: store.id,
      reservationId: reservation.id,
      to,
      subject,
      templateType: "payment_request",
      status: "sent",
      messageId: result.messageId,
    });
    return { success: true };
  } catch (error) {
    await logEmail({
      storeId: store.id,
      reservationId: reservation.id,
      to,
      subject,
      templateType: "payment_request",
      status: "failed",
      error: String(error),
    });
    throw error;
  }
}

// Deposit Authorization Request Email (for requesting deposit authorization hold)
export async function sendDepositAuthorizationRequestEmail({
  to,
  store,
  customer,
  reservation,
  depositAmount,
  authorizationUrl,
  customMessage,
  customContent,
  locale = "fr",
}: {
  to: string;
  store: Store;
  customer: Customer;
  reservation: {
    /** Frozen at creation; null or absent for a reservation older than its own currency. */
    currency?: string | null;
    id: string;
    number: string;
  };
  depositAmount: number;
  authorizationUrl: string;
  customMessage?: string;
  /** The store's template for this email: its subject and its message. */
  customContent?: EmailCustomContent;
  locale?: EmailLocale;
}) {
  const t = getEmailTranslations(locale);
  const defaultSubject = `${t.depositAuthorizationRequest.subject.replace("{number}", reservation.number)} - ${store.name}`;
  const subject = customContent?.subject
    ? customContent.subject.replace("{number}", reservation.number)
    : defaultSubject;

  const logo = await resolveEmailLogo(getLogoForLightBackground(store));
  const html = await render(
    DepositAuthorizationRequestEmail({
      storeName: store.name,
      logoUrl: logo.url,
      primaryColor: store.theme?.primaryColor || "#0066FF",
      storeAddress: store.address,
      storeEmail: store.email,
      storePhone: store.phone,
      customerFirstName: customer.firstName,
      reservationNumber: reservation.number,
      depositAmount,
      authorizationUrl,
      customMessage,
      customContent,
      locale,
      currency: currencyOf(store, reservation),
    }),
  );

  try {
    const result = await sendEmail({
      to,
      subject,
      html,
      attachments: logo.attachments,
      fromName: store.name,
    });
    await logEmail({
      storeId: store.id,
      reservationId: reservation.id,
      to,
      subject,
      templateType: "deposit_authorization_request",
      status: "sent",
      messageId: result.messageId,
    });
    return { success: true };
  } catch (error) {
    await logEmail({
      storeId: store.id,
      reservationId: reservation.id,
      to,
      subject,
      templateType: "deposit_authorization_request",
      status: "failed",
      error: String(error),
    });
    throw error;
  }
}

// Quote Sent Email
export async function sendQuoteSentEmail({
  to,
  store,
  customer,
  reservation,
  items,
  reservationUrl,
  customContent,
  locale = "fr",
  logId,
}: {
  to: string;
  store: Store;
  customer: Customer;
  reservation: ReservationEmailDetails & {
    /** Frozen at creation; null or absent for a reservation older than its own currency. */
    currency?: string | null;
    id: string;
    number: string;
    startDate: Date;
    endDate: Date;
  };
  items: EmailItem[];
  reservationUrl: string;
  /** The store's template for this email: its subject and its message. */
  customContent?: EmailCustomContent;
  locale?: EmailLocale;
  /** The id of the e-mail's `sent` log row (`logEmail`). */
  logId?: string;
}) {
  const t = getEmailTranslations(locale);
  const defaultSubject = `${t.quoteSent.subject.replace("{number}", reservation.number)} - ${store.name}`;
  const subject = customContent?.subject
    ? customContent.subject.replace("{number}", reservation.number)
    : defaultSubject;

  const logo = await resolveEmailLogo(getLogoForLightBackground(store));
  const html = await render(
    QuoteSentEmail({
      storeName: store.name,
      logoUrl: logo.url,
      primaryColor: store.theme?.primaryColor || "#0066FF",
      storeAddress: store.address,
      storeEmail: store.email,
      storePhone: store.phone,
      storeTimezone: store.settings?.timezone,
      storeCountry: store.settings?.country,
      customerFirstName: customer.firstName,
      reservationNumber: reservation.number,
      startDate: reservation.startDate,
      endDate: reservation.endDate,
      items,
      ...toReservationEmailProps(reservation),
      reservationUrl,
      customContent,
      locale,
      currency: currencyOf(store, reservation),
    }),
  );

  try {
    const result = await sendEmail({
      to,
      subject,
      html,
      attachments: logo.attachments,
      fromName: store.name,
    });
    await logEmail({
      id: logId,
      storeId: store.id,
      reservationId: reservation.id,
      to,
      subject,
      templateType: "quote_sent",
      status: "sent",
      messageId: result.messageId,
    });
    return { success: true };
  } catch (error) {
    await logEmail({
      storeId: store.id,
      reservationId: reservation.id,
      to,
      subject,
      templateType: "quote_sent",
      status: "failed",
      error: String(error),
    });
    throw error;
  }
}

// Supplier invoice received (admin / store owner)
export async function sendSupplierInvoiceReceivedEmail({
  to,
  store,
  invoice,
  dashboardUrl,
  locale = "fr",
}: {
  to: string;
  store: Store;
  invoice: {
    sellerName: string;
    number: string;
    totalInclTax: string;
    currency: string;
  };
  dashboardUrl: string;
  locale?: EmailLocale;
}) {
  const t = getEmailTranslations(locale);
  const subject = t.supplierInvoiceReceived.subject;
  const html = await render(
    SupplierInvoiceReceivedEmail({
      storeName: store.name,
      sellerName: invoice.sellerName,
      invoiceNumber: invoice.number,
      totalInclTax: invoice.totalInclTax,
      currency: invoice.currency,
      dashboardUrl,
      locale,
    }),
  );

  try {
    const result = await sendEmail({ to, subject, html, fromName: "Louez.io" });
    await logEmail({
      storeId: store.id,
      to,
      subject,
      templateType: "supplier_invoice_received",
      status: "sent",
      messageId: result.messageId,
    });
    return { success: true };
  } catch (error) {
    await logEmail({
      storeId: store.id,
      to,
      subject,
      templateType: "supplier_invoice_received",
      status: "failed",
      error: String(error),
    });
    throw error;
  }
}

// Liens partenaires: a partner's e-mail (a booking credited, a payment, a month's statement)
export async function sendPartnerNotificationEmail({
  to,
  storeName,
  storeLogoUrl,
  primaryColor,
  partnerName,
  notification,
  spaceUrl,
  locale = "fr",
}: {
  to: string;
  storeName: string;
  storeLogoUrl?: string | null;
  /** The store's colour: the e-mail wears it, as its customers' e-mails do. */
  primaryColor?: string | null;
  partnerName: string;
  notification: PartnerNotification;
  spaceUrl: string;
  locale?: EmailLocale;
}) {
  const subject = getPartnerNotificationSubject(locale, storeName, notification);
  const logo = await resolveEmailLogo(storeLogoUrl);
  const html = await render(
    PartnerNotificationEmail({
      storeName,
      storeLogoUrl: logo.url,
      primaryColor: primaryColor ?? undefined,
      partnerName,
      notification,
      spaceUrl,
      locale,
    }),
  );
  const result = await sendEmail({
    to,
    subject,
    html,
    attachments: logo.attachments,
    fromName: storeName,
  });
  return { success: true, messageId: result.messageId };
}

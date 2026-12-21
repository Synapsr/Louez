import { supplementalMessages } from "@/lib/i18n/supplemental-messages";
/**
 * Localized web and native push payloads, mirroring the admin SMS/Discord template
 * approach: one title per event dispatchNotification can push. The native
 * variant keeps payment details off the phone's lock screen. The admin
 * reminders go through dispatchAdminReminder, which has no push channel.
 */
import { dashboardPath } from "@louez/api/platform/links";
import type { NotificationEventType } from "@louez/types";
import { formatCurrency } from "@louez/utils";

import type { EmailLocale } from "@/lib/email/i18n";
import type { NotificationContext } from "@/lib/notifications/dispatcher";
import {
  paymentCurrencyOf,
  reservationCurrencyOf,
} from "@/lib/notifications/util.notification-currency";

import type { PushPayload } from "./client";

type PushEventType = Exclude<
  NotificationEventType,
  "reservation_reminder_pickup" | "reservation_reminder_return"
>;

function supplementalTitles(
  locale: keyof typeof supplementalMessages,
): Record<PushEventType, string> {
  const messages = supplementalMessages[locale];
  return {
    reservation_new: messages.notifications_NEW_RESERVATION_TITLE,
    reservation_confirmed: messages.notifications_RESERVATION_CONFIRMED_TITLE,
    reservation_rejected: messages.notifications_RESERVATION_REJECTED_TITLE,
    reservation_cancelled: messages.notifications_RESERVATION_CANCELLED_TITLE,
    reservation_picked_up: messages.notifications_RESERVATION_PICKED_UP_TITLE,
    reservation_completed: messages.notifications_RESERVATION_COMPLETED_TITLE,
    payment_received: messages.notifications_PAYMENT_RECEIVED_TITLE,
    payment_failed: messages.notifications_PAYMENT_FAILED_TITLE,
    payment_disputed: messages.notifications_PAYMENT_DISPUTED_TITLE,
  };
}

// Title per event and locale (13 languages). The body is data-only
// (customer · #number · amount), so it needs no translation.
const PUSH_TITLES: Record<EmailLocale, Record<PushEventType, string>> = {
  fr: {
    reservation_new: "Nouvelle réservation",
    reservation_confirmed: "Réservation confirmée",
    reservation_rejected: "Réservation refusée",
    reservation_cancelled: "Réservation annulée",
    reservation_picked_up: "Matériel retiré",
    reservation_completed: "Réservation terminée",
    payment_received: "Paiement reçu",
    payment_failed: "Échec du paiement",
    payment_disputed: "Paiement contesté",
  },
  en: {
    reservation_new: "New reservation",
    reservation_confirmed: "Reservation confirmed",
    reservation_rejected: "Reservation rejected",
    reservation_cancelled: "Reservation cancelled",
    reservation_picked_up: "Equipment picked up",
    reservation_completed: "Reservation completed",
    payment_received: "Payment received",
    payment_failed: "Payment failed",
    payment_disputed: "Payment disputed",
  },
  de: {
    reservation_new: "Neue Reservierung",
    reservation_confirmed: "Reservierung bestätigt",
    reservation_rejected: "Reservierung abgelehnt",
    reservation_cancelled: "Reservierung storniert",
    reservation_picked_up: "Ausrüstung abgeholt",
    reservation_completed: "Reservierung abgeschlossen",
    payment_received: "Zahlung erhalten",
    payment_failed: "Zahlung fehlgeschlagen",
    payment_disputed: "Zahlung angefochten",
  },
  es: {
    reservation_new: "Nueva reserva",
    reservation_confirmed: "Reserva confirmada",
    reservation_rejected: "Reserva rechazada",
    reservation_cancelled: "Reserva cancelada",
    reservation_picked_up: "Equipo recogido",
    reservation_completed: "Reserva completada",
    payment_received: "Pago recibido",
    payment_failed: "Pago fallido",
    payment_disputed: "Pago impugnado",
  },
  it: {
    reservation_new: "Nuova prenotazione",
    reservation_confirmed: "Prenotazione confermata",
    reservation_rejected: "Prenotazione rifiutata",
    reservation_cancelled: "Prenotazione annullata",
    reservation_picked_up: "Attrezzatura ritirata",
    reservation_completed: "Prenotazione completata",
    payment_received: "Pagamento ricevuto",
    payment_failed: "Pagamento non riuscito",
    payment_disputed: "Pagamento contestato",
  },
  nl: {
    reservation_new: "Nieuwe reservering",
    reservation_confirmed: "Reservering bevestigd",
    reservation_rejected: "Reservering geweigerd",
    reservation_cancelled: "Reservering geannuleerd",
    reservation_picked_up: "Materiaal opgehaald",
    reservation_completed: "Reservering afgerond",
    payment_received: "Betaling ontvangen",
    payment_failed: "Betaling mislukt",
    payment_disputed: "Betaling betwist",
  },
  pl: {
    reservation_new: "Nowa rezerwacja",
    reservation_confirmed: "Rezerwacja potwierdzona",
    reservation_rejected: "Rezerwacja odrzucona",
    reservation_cancelled: "Rezerwacja anulowana",
    reservation_picked_up: "Sprzęt odebrany",
    reservation_completed: "Rezerwacja zakończona",
    payment_received: "Płatność otrzymana",
    payment_failed: "Płatność nieudana",
    payment_disputed: "Płatność zakwestionowana",
  },
  pt: {
    reservation_new: "Nova reserva",
    reservation_confirmed: "Reserva confirmada",
    reservation_rejected: "Reserva recusada",
    reservation_cancelled: "Reserva cancelada",
    reservation_picked_up: "Equipamento retirado",
    reservation_completed: "Reserva concluída",
    payment_received: "Pagamento recebido",
    payment_failed: "Falha no pagamento",
    payment_disputed: "Pagamento contestado",
  },

  zh: supplementalTitles("zh"),
  ja: supplementalTitles("ja"),
  ru: supplementalTitles("ru"),
  id: supplementalTitles("id"),
  ko: supplementalTitles("ko"),
};

const isPushEvent = (eventType: NotificationEventType): eventType is PushEventType =>
  eventType !== "reservation_reminder_pickup" && eventType !== "reservation_reminder_return";

const isPaymentEvent = (eventType: PushEventType) =>
  eventType === "payment_received" ||
  eventType === "payment_failed" ||
  eventType === "payment_disputed";

// What a payment push to the app says instead of the customer and the amount.
const PAYMENT_DETAILS_IN_APP: Record<EmailLocale, string> = {
  fr: "Ouvrez la réservation pour voir le détail.",
  en: "Open the reservation to see the details.",
  de: "Öffnen Sie die Reservierung, um die Details zu sehen.",
  es: "Abra la reserva para ver los detalles.",
  it: "Apri la prenotazione per vedere i dettagli.",
  nl: "Open de reservering om de details te bekijken.",
  pl: "Otwórz rezerwację, aby zobaczyć szczegóły.",
  pt: "Abra a reserva para ver os detalhes.",
  zh: "打开预订查看详情。",
  ja: "予約を開いて詳細を確認してください。",
  ru: "Откройте бронирование, чтобы увидеть подробности.",
  id: "Buka reservasi untuk melihat detailnya.",
  ko: "예약을 열어 자세한 내용을 확인하세요.",
};

const HOUR = 60 * 60;
const DAY = 24 * HOUR;

/**
 * How long Expo keeps trying a phone that is off or out of reach, in seconds,
 * instead of weeks: a request or a payment problem waits for an answer for a
 * day, and the news of a change already made is stale after an hour.
 */
const NATIVE_PUSH_TTL: Record<PushEventType, number> = {
  reservation_new: DAY,
  reservation_cancelled: DAY,
  payment_failed: DAY,
  payment_disputed: DAY,
  reservation_confirmed: HOUR,
  reservation_rejected: HOUR,
  reservation_picked_up: HOUR,
  reservation_completed: HOUR,
  payment_received: HOUR,
};

export function buildAdminPushPayload(
  eventType: NotificationEventType,
  ctx: NotificationContext,
  locale: EmailLocale,
): (PushPayload & { url: string }) | null {
  if (!isPushEvent(eventType) || !ctx.reservation) return null;

  // As the dashboard shows the amount: "$340.00", "R$ 600,00", "120,00 €".
  const amount =
    isPaymentEvent(eventType) && ctx.payment
      ? formatCurrency(ctx.payment.amount, paymentCurrencyOf(ctx))
      : formatCurrency(ctx.reservation.totalAmount, reservationCurrencyOf(ctx));
  const customerName = ctx.customer
    ? `${ctx.customer.firstName} ${ctx.customer.lastName}`.trim()
    : "";
  const title = (PUSH_TITLES[locale] ?? PUSH_TITLES.en)[eventType];
  const bodyParts = [customerName, `#${ctx.reservation.number}`, amount].filter(Boolean);
  return {
    title: `${ctx.store.name} · ${title}`,
    body: bodyParts.join(" · "),
    url: dashboardPath(
      ctx.store,
      `/dashboard/reservations/${encodeURIComponent(ctx.reservation.id)}`,
    ),
    tag: `reservation-${ctx.reservation.id}`,
  };
}

/**
 * The push to the Louez app, which iOS and Android show on the lock screen
 * and which goes through Expo, Apple and Google: a payment says what happened
 * and opens the reservation, without the customer's name or the amount. A
 * reservation keeps the web push's body, which the owner needs to answer it.
 */
export function buildAdminNativePushPayload(
  eventType: NotificationEventType,
  ctx: NotificationContext,
  locale: EmailLocale,
): { title: string; body: string; url: string; ttl: number } | null {
  const payload = buildAdminPushPayload(eventType, ctx, locale);
  if (!payload || !isPushEvent(eventType)) return null;
  return {
    title: payload.title,
    body: isPaymentEvent(eventType)
      ? (PAYMENT_DETAILS_IN_APP[locale] ?? PAYMENT_DETAILS_IN_APP.en)
      : payload.body,
    url: payload.url,
    ttl: NATIVE_PUSH_TTL[eventType],
  };
}

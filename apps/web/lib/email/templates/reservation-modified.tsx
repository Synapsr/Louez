import { supplementalMessages } from "@/lib/i18n/supplemental-messages";
import { BaseLayout } from "./base-layout";
import { CtaButton, EmailHeading, EmailText, ReservationPeriod } from "./components";
import { getDateFormatPatterns, getEmailTranslations, type EmailLocale } from "../i18n";
import { formatEmailDateInStoreTimezone } from "../date-time";

interface ReservationModifiedEmailProps {
  storeName: string;
  logoUrl?: string | null;
  primaryColor?: string;
  storeAddress?: string | null;
  storePhone?: string | null;
  storeEmail?: string | null;
  storeTimezone?: string | null;
  storeCountry?: string | null;
  customerFirstName: string;
  reservationNumber: string;
  previousStartDate?: Date | null;
  previousEndDate?: Date | null;
  startDate: Date;
  endDate: Date;
  reservationUrl: string;
  locale?: EmailLocale;
}

const messagesByLocale: Record<
  EmailLocale,
  {
    subject: string;
    title: string;
    body: string;
    scheduleChanged: string;
    previousSchedule: string;
    fromTo: string;
  }
> = {
  fr: {
    subject: "Votre réservation #{number} a été modifiée",
    title: "Réservation modifiée",
    body: "Votre réservation #{number} a été mise à jour. Vous pouvez consulter les détails à jour depuis votre espace client.",
    scheduleChanged: "L'horaire de votre réservation a changé.",
    previousSchedule: "Ancien horaire",
    fromTo: "Du {startDate} au {endDate}",
  },
  en: {
    subject: "Your reservation #{number} was updated",
    title: "Reservation updated",
    body: "Your reservation #{number} has been updated. You can view the latest details from your customer account.",
    scheduleChanged: "Your reservation schedule has changed.",
    previousSchedule: "Previous schedule",
    fromTo: "From {startDate} to {endDate}",
  },
  de: {
    subject: "Ihre Reservierung #{number} wurde aktualisiert",
    title: "Reservierung aktualisiert",
    body: "Ihre Reservierung #{number} wurde aktualisiert. Sie können die aktuellen Details in Ihrem Kundenkonto einsehen.",
    scheduleChanged: "Der Zeitplan Ihrer Reservierung hat sich geändert.",
    previousSchedule: "Bisheriger Zeitplan",
    fromTo: "Von {startDate} bis {endDate}",
  },
  es: {
    subject: "Su reserva #{number} ha sido modificada",
    title: "Reserva modificada",
    body: "Su reserva #{number} se ha actualizado. Puede ver los detalles actualizados desde su cuenta de cliente.",
    scheduleChanged: "El horario de su reserva ha cambiado.",
    previousSchedule: "Horario anterior",
    fromTo: "Del {startDate} al {endDate}",
  },
  it: {
    subject: "La tua prenotazione #{number} è stata modificata",
    title: "Prenotazione modificata",
    body: "La tua prenotazione #{number} è stata aggiornata. Puoi vedere i dettagli aggiornati dal tuo account cliente.",
    scheduleChanged: "L’orario della tua prenotazione è cambiato.",
    previousSchedule: "Orario precedente",
    fromTo: "Dal {startDate} al {endDate}",
  },
  nl: {
    subject: "Uw reservering #{number} is gewijzigd",
    title: "Reservering gewijzigd",
    body: "Uw reservering #{number} is bijgewerkt. U kunt de actuele details bekijken in uw klantaccount.",
    scheduleChanged: "De planning van uw reservering is gewijzigd.",
    previousSchedule: "Vorige planning",
    fromTo: "Van {startDate} tot {endDate}",
  },
  pl: {
    subject: "Twoja rezerwacja #{number} została zmieniona",
    title: "Rezerwacja zmieniona",
    body: "Twoja rezerwacja #{number} została zaktualizowana. Aktualne szczegóły znajdziesz na swoim koncie klienta.",
    scheduleChanged: "Termin Twojej rezerwacji uległ zmianie.",
    previousSchedule: "Poprzedni termin",
    fromTo: "Od {startDate} do {endDate}",
  },
  pt: {
    subject: "A sua reserva #{number} foi alterada",
    title: "Reserva alterada",
    body: "A sua reserva #{number} foi atualizada. Pode consultar os detalhes atualizados na sua conta de cliente.",
    scheduleChanged: "O horario da sua reserva foi alterado.",
    previousSchedule: "Horario anterior",
    fromTo: "De {startDate} ate {endDate}",
  },

  zh: {
    subject: supplementalMessages.zh.reservation_modified_messagesByLocale_subject,
    title: supplementalMessages.zh.reservation_modified_messagesByLocale_title,
    body: supplementalMessages.zh.reservation_modified_messagesByLocale_body,
    scheduleChanged: supplementalMessages.zh.reservation_modified_messagesByLocale_scheduleChanged,
    previousSchedule:
      supplementalMessages.zh.reservation_modified_messagesByLocale_previousSchedule,
    fromTo: supplementalMessages.zh.reservation_modified_messagesByLocale_fromTo,
  },
  ja: {
    subject: supplementalMessages.ja.reservation_modified_messagesByLocale_subject,
    title: supplementalMessages.ja.reservation_modified_messagesByLocale_title,
    body: supplementalMessages.ja.reservation_modified_messagesByLocale_body,
    scheduleChanged: supplementalMessages.ja.reservation_modified_messagesByLocale_scheduleChanged,
    previousSchedule:
      supplementalMessages.ja.reservation_modified_messagesByLocale_previousSchedule,
    fromTo: supplementalMessages.ja.reservation_modified_messagesByLocale_fromTo,
  },
  ru: {
    subject: supplementalMessages.ru.reservation_modified_messagesByLocale_subject,
    title: supplementalMessages.ru.reservation_modified_messagesByLocale_title,
    body: supplementalMessages.ru.reservation_modified_messagesByLocale_body,
    scheduleChanged: supplementalMessages.ru.reservation_modified_messagesByLocale_scheduleChanged,
    previousSchedule:
      supplementalMessages.ru.reservation_modified_messagesByLocale_previousSchedule,
    fromTo: supplementalMessages.ru.reservation_modified_messagesByLocale_fromTo,
  },
  id: {
    subject: supplementalMessages.id.reservation_modified_messagesByLocale_subject,
    title: supplementalMessages.id.reservation_modified_messagesByLocale_title,
    body: supplementalMessages.id.reservation_modified_messagesByLocale_body,
    scheduleChanged: supplementalMessages.id.reservation_modified_messagesByLocale_scheduleChanged,
    previousSchedule:
      supplementalMessages.id.reservation_modified_messagesByLocale_previousSchedule,
    fromTo: supplementalMessages.id.reservation_modified_messagesByLocale_fromTo,
  },
  ko: {
    subject: supplementalMessages.ko.reservation_modified_messagesByLocale_subject,
    title: supplementalMessages.ko.reservation_modified_messagesByLocale_title,
    body: supplementalMessages.ko.reservation_modified_messagesByLocale_body,
    scheduleChanged: supplementalMessages.ko.reservation_modified_messagesByLocale_scheduleChanged,
    previousSchedule:
      supplementalMessages.ko.reservation_modified_messagesByLocale_previousSchedule,
    fromTo: supplementalMessages.ko.reservation_modified_messagesByLocale_fromTo,
  },
};

export function getReservationModifiedEmailSubject(
  reservationNumber: string,
  locale: EmailLocale = "fr",
) {
  return messagesByLocale[locale].subject.replace("{number}", reservationNumber);
}

export function ReservationModifiedEmail({
  storeName,
  logoUrl,
  primaryColor,
  storeAddress,
  storePhone,
  storeEmail,
  storeTimezone,
  storeCountry,
  customerFirstName,
  reservationNumber,
  previousStartDate,
  previousEndDate,
  startDate,
  endDate,
  reservationUrl,
  locale = "fr",
}: ReservationModifiedEmailProps) {
  const t = getEmailTranslations(locale);
  const tc = t.common;
  const messages = messagesByLocale[locale];
  const datePatterns = getDateFormatPatterns(locale);
  const hasScheduleChange =
    previousStartDate instanceof Date &&
    previousEndDate instanceof Date &&
    (previousStartDate.getTime() !== startDate.getTime() ||
      previousEndDate.getTime() !== endDate.getTime());

  const formatPeriod = (periodStart: Date, periodEnd: Date) =>
    messages.fromTo
      .replace(
        "{startDate}",
        formatEmailDateInStoreTimezone(
          periodStart,
          locale,
          datePatterns.full,
          storeTimezone,
          storeCountry,
        ),
      )
      .replace(
        "{endDate}",
        formatEmailDateInStoreTimezone(
          periodEnd,
          locale,
          datePatterns.full,
          storeTimezone,
          storeCountry,
        ),
      );

  return (
    <BaseLayout
      preview={messages.subject.replace("{number}", reservationNumber)}
      storeName={storeName}
      logoUrl={logoUrl}
      primaryColor={primaryColor}
      storeEmail={storeEmail}
      storePhone={storePhone}
      storeAddress={storeAddress}
      locale={locale}
    >
      <EmailHeading subtitle={tc.reservationNumber.replace("{number}", reservationNumber)}>
        {messages.title}
      </EmailHeading>

      <EmailText>{tc.greeting.replace("{name}", customerFirstName)}</EmailText>

      <EmailText>{messages.body.replace("{number}", reservationNumber)}</EmailText>

      {hasScheduleChange && previousStartDate && previousEndDate && (
        <>
          <EmailText>{messages.scheduleChanged}</EmailText>
          <EmailText muted small>
            {messages.previousSchedule}
            <br />
            {formatPeriod(previousStartDate, previousEndDate)}
          </EmailText>
        </>
      )}

      <ReservationPeriod
        startDate={startDate}
        endDate={endDate}
        locale={locale}
        storeTimezone={storeTimezone}
        storeCountry={storeCountry}
      />

      <CtaButton href={reservationUrl} label={tc.viewReservation} primaryColor={primaryColor} />
    </BaseLayout>
  );
}

export default ReservationModifiedEmail;

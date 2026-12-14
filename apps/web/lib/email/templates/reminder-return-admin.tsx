import { Section } from "@react-email/components";
import { BaseLayoutSimple } from "./base-layout-simple";
import { LOUEZ_BRAND_COLOR } from "./components/theme";
import {
  CtaButton,
  DetailRow,
  EmailHeading,
  EmailText,
  FooterNote,
  InfoCard,
  ReservationPlaces,
  getReservationLegPlaces,
  stripLabelColon,
  styles,
  type ReservationEmailPlacesSource,
} from "./components";
import {
  getEmailTranslations,
  getDateFormatPatterns,
  getCurrencyFormatter,
  type EmailLocale,
} from "../i18n";
import { formatEmailDateInStoreTimezone, getStoreTimezoneLabel } from "../date-time";

interface ReminderReturnAdminEmailProps extends ReservationEmailPlacesSource {
  storeName: string;
  storeTimezone?: string | null;
  storeCountry?: string | null;
  customerFirstName: string;
  customerLastName: string;
  customerEmail: string;
  customerPhone?: string | null;
  reservationNumber: string;
  endDate: Date;
  total: number;
  dashboardUrl: string;
  currency?: string;
  locale?: EmailLocale;
}

export function ReminderReturnAdminEmail({
  storeName,
  storeTimezone,
  storeCountry,
  customerFirstName,
  customerLastName,
  customerEmail,
  customerPhone,
  reservationNumber,
  endDate,
  total,
  dashboardUrl,
  currency = "EUR",
  locale = "fr",
  ...reservation
}: ReminderReturnAdminEmailProps) {
  const t = getEmailTranslations(locale);
  const messages = t.reminderReturnAdmin;
  const datePatterns = getDateFormatPatterns(locale);
  const formatCurrency = getCurrencyFormatter(locale, currency);
  const timezoneLabel = getStoreTimezoneLabel(endDate, storeTimezone, storeCountry);
  // The store's own address goes without saying for its team: only a delivery,
  // a collection or one of its locations is named.
  const places = getReservationLegPlaces(reservation, { name: storeName, address: null }, "return");
  const timezoneLine =
    typeof t.common.timezone === "string"
      ? t.common.timezone.replace("{timezone}", timezoneLabel)
      : `Timezone: ${timezoneLabel}`;

  return (
    <BaseLayoutSimple
      preview={messages.subject.replace("{number}", reservationNumber)}
      locale={locale}
    >
      <EmailHeading>{messages.title}</EmailHeading>

      <EmailText>{messages.body.replace("{number}", reservationNumber)}</EmailText>

      <InfoCard
        label={
          places[0]?.kind === "collection"
            ? t.common.legs.collection
            : stripLabelColon(messages.scheduledReturn)
        }
        value={formatEmailDateInStoreTimezone(
          endDate,
          locale,
          datePatterns.full,
          storeTimezone,
          storeCountry,
        )}
        footnote={timezoneLine}
      >
        <ReservationPlaces places={places} messages={t.common} quiet />
      </InfoCard>

      <Section style={styles.card}>
        <DetailRow
          label={stripLabelColon(messages.customer)}
          value={`${customerFirstName} ${customerLastName}`}
        />
        <DetailRow label={stripLabelColon(messages.email)} value={customerEmail} />
        {customerPhone && (
          <DetailRow label={stripLabelColon(messages.phone)} value={customerPhone} />
        )}
        <DetailRow label={stripLabelColon(messages.amount)} value={formatCurrency(total)} />
      </Section>

      <CtaButton
        href={dashboardUrl}
        label={messages.viewReservation}
        primaryColor={LOUEZ_BRAND_COLOR}
      />

      <FooterNote>{messages.connectToManage}</FooterNote>
    </BaseLayoutSimple>
  );
}

export default ReminderReturnAdminEmail;

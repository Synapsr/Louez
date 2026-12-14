import { BaseLayout } from "./base-layout";
import {
  EmailHeading,
  EmailText,
  InfoCard,
  ReservationPlaces,
  Signature,
  StoreNote,
  getReservationLegPlaces,
  resolveCustomContent,
  type ReservationEmailPlacesSource,
} from "./components";
import {
  getEmailTranslator,
  getEmailTranslations,
  getDateFormatPatterns,
  type EmailLocale,
} from "../i18n";
import type { EmailCustomContent } from "@louez/types";
import { formatEmailDateInStoreTimezone, getStoreTimezoneLabel } from "../date-time";

interface ReminderReturnEmailProps extends ReservationEmailPlacesSource {
  storeName: string;
  logoUrl?: string | null;
  primaryColor?: string;
  storeAddress?: string | null;
  storeEmail?: string | null;
  storePhone?: string | null;
  storeTimezone?: string | null;
  storeCountry?: string | null;
  customerFirstName: string;
  reservationNumber: string;
  endDate: Date;
  customContent?: EmailCustomContent;
  /** Free text the store owner added when sending this reminder by hand. */
  additionalMessage?: string | null;
  locale?: EmailLocale;
}

export function ReminderReturnEmail({
  storeName,
  logoUrl,
  primaryColor,
  storeAddress,
  storeEmail,
  storePhone,
  storeTimezone,
  storeCountry,
  customerFirstName,
  reservationNumber,
  endDate,
  customContent,
  additionalMessage,
  locale = "fr",
  ...reservation
}: ReminderReturnEmailProps) {
  const t = getEmailTranslations(locale);
  const translate = getEmailTranslator(locale);
  const messages = t.reminderReturn;
  const tc = t.common;
  const places = getReservationLegPlaces(
    reservation,
    { name: storeName, address: storeAddress ?? null },
    "return",
  );
  const datePatterns = getDateFormatPatterns(locale);
  const formattedEndDate = formatEmailDateInStoreTimezone(
    endDate,
    locale,
    datePatterns.full,
    storeTimezone,
    storeCountry,
  );
  const timezoneLabel = getStoreTimezoneLabel(endDate, storeTimezone, storeCountry);
  const timezoneLine =
    typeof tc.timezone === "string"
      ? tc.timezone.replace("{timezone}", timezoneLabel)
      : `Timezone: ${timezoneLabel}`;

  const { greeting, message, signature } = resolveCustomContent(
    customContent,
    {
      greeting: tc.greeting,
      signature: `${messages.thanks}\n${tc.team.replace("{storeName}", storeName)}`,
    },
    { name: customerFirstName, number: reservationNumber },
  );

  return (
    <BaseLayout
      preview={
        customContent?.subject?.replace("{number}", reservationNumber) ||
        translate("reminderReturn.subject", { date: formattedEndDate })
      }
      storeName={storeName}
      logoUrl={logoUrl}
      primaryColor={primaryColor}
      storeEmail={storeEmail}
      storePhone={storePhone}
      storeAddress={storeAddress}
      locale={locale}
    >
      <EmailHeading
        status={{ value: "ongoing", locale }}
        subtitle={tc.reservationNumber.replace("{number}", reservationNumber)}
      >
        {messages.title}
      </EmailHeading>

      <EmailText>{greeting}</EmailText>

      <EmailText>
        {translate("reminderReturn.body", {
          number: reservationNumber,
          date: formattedEndDate,
        })}
      </EmailText>

      <StoreNote message={message} primaryColor={primaryColor} />

      <StoreNote message={additionalMessage} primaryColor={primaryColor} />

      <InfoCard
        label={places[0]?.kind === "collection" ? tc.legs.collection : messages.scheduledReturn}
        value={formattedEndDate}
        footnote={timezoneLine}
      >
        <ReservationPlaces places={places} messages={tc} quiet />
      </InfoCard>

      <EmailText>{messages.returnInfo}</EmailText>

      <Signature text={signature} />
    </BaseLayout>
  );
}

export default ReminderReturnEmail;

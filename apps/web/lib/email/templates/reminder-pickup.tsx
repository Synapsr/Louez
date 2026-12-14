import { BaseLayout } from "./base-layout";
import {
  Callout,
  CtaButton,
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
import { getEmailTranslations, getDateFormatPatterns, type EmailLocale } from "../i18n";
import type { EmailCustomContent } from "@louez/types";
import { formatEmailDateInStoreTimezone, getStoreTimezoneLabel } from "../date-time";

interface ReminderPickupEmailProps extends ReservationEmailPlacesSource {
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
  startDate: Date;
  reservationUrl: string;
  /** Set while the customer has not signed the contract: the reminder asks them to. */
  contractSignatureUrl?: string;
  customContent?: EmailCustomContent;
  /** Free text the store owner added when sending this reminder by hand. */
  additionalMessage?: string | null;
  locale?: EmailLocale;
}

export function ReminderPickupEmail({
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
  startDate,
  reservationUrl,
  contractSignatureUrl,
  customContent,
  additionalMessage,
  locale = "fr",
  ...reservation
}: ReminderPickupEmailProps) {
  const t = getEmailTranslations(locale);
  const messages = t.reminderPickup;
  const tc = t.common;
  const datePatterns = getDateFormatPatterns(locale);
  const timezoneLabel = getStoreTimezoneLabel(startDate, storeTimezone, storeCountry);
  const timezoneLine =
    typeof tc.timezone === "string"
      ? tc.timezone.replace("{timezone}", timezoneLabel)
      : `Timezone: ${timezoneLabel}`;

  const places = getReservationLegPlaces(
    reservation,
    { name: storeName, address: storeAddress ?? null },
    "pickup",
  );

  const { greeting, message, signature } = resolveCustomContent(
    customContent,
    {
      greeting: tc.greeting,
      signature: `${messages.seeTomorrow}\n${tc.team.replace("{storeName}", storeName)}`,
    },
    { name: customerFirstName, number: reservationNumber },
  );

  return (
    <BaseLayout
      preview={customContent?.subject?.replace("{number}", reservationNumber) || messages.subject}
      storeName={storeName}
      logoUrl={logoUrl}
      primaryColor={primaryColor}
      storeEmail={storeEmail}
      storePhone={storePhone}
      storeAddress={storeAddress}
      locale={locale}
    >
      <EmailHeading
        status={{ value: "confirmed", locale }}
        subtitle={tc.reservationNumber.replace("{number}", reservationNumber)}
      >
        {messages.title}
      </EmailHeading>

      <EmailText>{greeting}</EmailText>

      <EmailText>{messages.body.replace("{number}", reservationNumber)}</EmailText>

      <StoreNote message={message} primaryColor={primaryColor} />

      <StoreNote message={additionalMessage} primaryColor={primaryColor} />

      <InfoCard
        label={places[0]?.kind === "delivery" ? tc.legs.delivery : messages.scheduledPickup}
        value={formatEmailDateInStoreTimezone(
          startDate,
          locale,
          datePatterns.full,
          storeTimezone,
          storeCountry,
        )}
        footnote={timezoneLine}
      >
        <ReservationPlaces places={places} messages={tc} quiet />
      </InfoCard>

      <EmailText small>
        {messages.dontForget} {messages.bringId} · {messages.bringConfirmation}
      </EmailText>

      <CtaButton href={reservationUrl} label={tc.viewReservation} primaryColor={primaryColor} />

      {contractSignatureUrl && (
        <Callout>
          <EmailText style={{ margin: "0" }}>{messages.contractSignature}</EmailText>
          <CtaButton
            href={contractSignatureUrl}
            label={messages.signContract}
            primaryColor={primaryColor}
            variant="outline"
            compact
          />
        </Callout>
      )}

      <Signature text={signature} />
    </BaseLayout>
  );
}

export default ReminderPickupEmail;

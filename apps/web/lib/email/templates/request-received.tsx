import { BaseLayout } from "./base-layout";
import {
  EmailHeading,
  EmailText,
  ReservationPeriod,
  Signature,
  StoreNote,
  resolveCustomContent,
} from "./components";
import { getEmailTranslations, type EmailLocale } from "../i18n";
import type { EmailCustomContent } from "@louez/types";

interface RequestReceivedEmailProps {
  storeName: string;
  logoUrl?: string | null;
  primaryColor?: string;
  storeEmail?: string | null;
  storePhone?: string | null;
  storeAddress?: string | null;
  storeTimezone?: string | null;
  storeCountry?: string | null;
  customerFirstName: string;
  reservationNumber: string;
  startDate: Date;
  endDate: Date;
  customContent?: EmailCustomContent;
  locale?: EmailLocale;
}

export function RequestReceivedEmail({
  storeName,
  logoUrl,
  primaryColor,
  storeEmail,
  storePhone,
  storeAddress,
  storeTimezone,
  storeCountry,
  customerFirstName,
  reservationNumber,
  startDate,
  endDate,
  customContent,
  locale = "fr",
}: RequestReceivedEmailProps) {
  const t = getEmailTranslations(locale);
  const messages = t.requestReceived;
  const tc = t.common;
  const { greeting, message, signature } = resolveCustomContent(
    customContent,
    {
      greeting: tc.greeting,
      signature: `${messages.seeYouSoon}\n${tc.team.replace("{storeName}", storeName)}`,
    },
    { name: customerFirstName, number: reservationNumber },
  );

  return (
    <BaseLayout
      preview={
        customContent?.subject?.replace("{number}", reservationNumber) ||
        messages.subject.replace("{number}", reservationNumber)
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
        status={{ value: "pending", locale }}
        subtitle={tc.reservationNumber.replace("{number}", reservationNumber)}
      >
        {messages.title}
      </EmailHeading>

      <EmailText>{greeting}</EmailText>

      <EmailText>{messages.body}</EmailText>

      <EmailText>{messages.review}</EmailText>

      <EmailText>{messages.confirmation}</EmailText>

      <StoreNote message={message} primaryColor={primaryColor} />

      <ReservationPeriod
        startDate={startDate}
        endDate={endDate}
        locale={locale}
        storeTimezone={storeTimezone}
        storeCountry={storeCountry}
      />

      <Signature text={signature} />
    </BaseLayout>
  );
}

export default RequestReceivedEmail;

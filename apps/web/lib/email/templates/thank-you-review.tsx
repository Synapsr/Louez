import { BaseLayout } from "./base-layout";
import { Text } from "@react-email/components";
import {
  CtaButton,
  EmailHeading,
  EmailText,
  FooterNote,
  StoreNote,
  resolveCustomContent,
} from "./components";
import type { EmailCustomContent } from "@louez/types";
import { getEmailTranslations, type EmailLocale } from "../i18n";
import { formatEmailDateRange } from "../date-time";

interface ThankYouReviewEmailProps {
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
  endDate: Date;
  reviewUrl: string;
  /** The store's Review Booster template: its message goes above the request. */
  customContent?: EmailCustomContent;
  locale?: EmailLocale;
}

export function ThankYouReviewEmail({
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
  endDate,
  reviewUrl,
  customContent,
  locale = "fr",
}: ThankYouReviewEmailProps) {
  const t = getEmailTranslations(locale);
  const messages = t.thankYouReview;
  const tc = t.common;
  const period = formatEmailDateRange(startDate, endDate, locale, storeTimezone, storeCountry);

  const { greeting, message } = resolveCustomContent(
    customContent,
    { greeting: tc.greeting, signature: "" },
    { name: customerFirstName, number: reservationNumber },
  );

  return (
    <BaseLayout
      preview={messages.subject}
      storeName={storeName}
      logoUrl={logoUrl}
      primaryColor={primaryColor}
      storeEmail={storeEmail}
      storePhone={storePhone}
      storeAddress={storeAddress}
      locale={locale}
    >
      <EmailHeading
        status={{ value: "completed", locale }}
        subtitle={`${tc.reservationNumber.replace("{number}", reservationNumber)} · ${period}`}
      >
        {messages.title}
      </EmailHeading>

      {/* Five stars, as text: they show in every client, images or not. */}
      <Text style={stars} aria-hidden>
        ★★★★★
      </Text>

      <EmailText>{greeting}</EmailText>

      <EmailText>{messages.body}</EmailText>

      <StoreNote message={message} primaryColor={primaryColor} />

      <CtaButton href={reviewUrl} label={messages.cta} primaryColor={primaryColor} />

      <FooterNote>{messages.disclaimer}</FooterNote>
    </BaseLayout>
  );
}

export default ThankYouReviewEmail;

const stars = {
  fontSize: "24px",
  lineHeight: "28px",
  letterSpacing: "4px",
  color: "#f2b200",
  margin: "0 0 20px 0",
};

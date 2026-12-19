import { Link } from "@react-email/components";
import { BaseLayout } from "./base-layout";
import {
  EmailHeading,
  EmailText,
  FooterNote,
  InfoCardItem,
  ReservationPeriod,
  emailTheme,
} from "./components";
import { getEmailTranslations, getCurrencyFormatter, type EmailLocale } from "../i18n";

interface ReservationCompletedEmailProps {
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
  depositAmount?: number | null;
  depositReturned?: boolean;
  storefrontUrl?: string;
  locale?: EmailLocale;
  currency?: string;
}

export function ReservationCompletedEmail({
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
  depositAmount,
  depositReturned = false,
  storefrontUrl,
  locale = "fr",
  currency = "EUR",
}: ReservationCompletedEmailProps) {
  const t = getEmailTranslations(locale);
  const messages = t.reservationCompleted;
  const tc = t.common;
  const formatCurrency = getCurrencyFormatter(locale, currency);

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
      <EmailHeading
        status={{ value: "completed", locale }}
        subtitle={tc.reservationNumber.replace("{number}", reservationNumber)}
      >
        {messages.title}
      </EmailHeading>

      <EmailText>{tc.greeting.replace("{name}", customerFirstName)}</EmailText>

      <EmailText>{messages.body.replace("{number}", reservationNumber)}</EmailText>

      <ReservationPeriod
        startDate={startDate}
        endDate={endDate}
        locale={locale}
        storeTimezone={storeTimezone}
        storeCountry={storeCountry}
      >
        {depositAmount != null && depositAmount > 0 && (
          <InfoCardItem
            label={tc.deposit}
            quiet
            value={
              depositReturned
                ? messages.depositReturned.replace("{amount}", formatCurrency(depositAmount))
                : messages.depositPending.replace("{amount}", formatCurrency(depositAmount))
            }
          />
        )}
      </ReservationPeriod>

      <EmailText>{messages.thankYouMessage}</EmailText>

      {/* Quiet link to the storefront */}
      {storefrontUrl && (
        <EmailText>
          <Link href={storefrontUrl} style={quietLink}>
            {messages.rentAgain}
          </Link>
        </EmailText>
      )}

      <FooterNote>{messages.seeYouSoon}</FooterNote>
    </BaseLayout>
  );
}

const quietLink = {
  color: emailTheme.colors.muted,
  textDecoration: "underline",
};

export default ReservationCompletedEmail;

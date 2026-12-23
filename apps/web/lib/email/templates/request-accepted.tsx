import { Link } from "@react-email/components";
import { BaseLayout } from "./base-layout";
import {
  CtaButton,
  EmailHeading,
  EmailText,
  FooterNote,
  ItemsTable,
  PaymentInstructions,
  ReservationPeriod,
  StoreNote,
  emailTheme,
  getReservationEmailPlaces,
  getReservationEmailTotals,
  resolveCustomContent,
  type EmailItem,
  type EmailPaymentInstructions,
  type ReservationEmailAmounts,
  type ReservationEmailPlacesSource,
} from "./components";
import { getEmailTranslations, getCurrencyFormatter, type EmailLocale } from "../i18n";
import type { EmailCustomContent } from "@louez/types";

interface RequestAcceptedEmailProps extends ReservationEmailAmounts, ReservationEmailPlacesSource {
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
  items: EmailItem[];
  reservationUrl: string;
  contractUrl: string;
  termsUrl?: string | null;
  paymentUrl?: string | null;
  /** How to pay outside online payment, while something is left to pay. */
  paymentInstructions?: EmailPaymentInstructions | null;
  customContent?: EmailCustomContent;
  locale?: EmailLocale;
  currency?: string;
}

export function RequestAcceptedEmail({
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
  items,
  reservationUrl,
  contractUrl,
  termsUrl,
  paymentUrl,
  paymentInstructions,
  customContent,
  locale = "fr",
  currency = "EUR",
  ...reservation
}: RequestAcceptedEmailProps) {
  const t = getEmailTranslations(locale);
  const messages = t.requestAccepted;
  const tc = t.common;
  const formatCurrency = getCurrencyFormatter(locale, currency);

  const { greeting, message } = resolveCustomContent(
    customContent,
    {
      greeting: tc.greeting,
      signature: `${tc.regards}\n${tc.team.replace("{storeName}", storeName)}`,
    },
    { name: customerFirstName, number: reservationNumber },
  );

  const places = getReservationEmailPlaces(reservation, {
    name: storeName,
    address: storeAddress ?? null,
  });
  const totals = getReservationEmailTotals(reservation, tc, locale);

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
        status={{ value: "confirmed", locale }}
        subtitle={tc.reservationNumber.replace("{number}", reservationNumber)}
      >
        {messages.title}
      </EmailHeading>

      <EmailText>{greeting}</EmailText>

      <EmailText>{messages.body.replace("{number}", reservationNumber)}</EmailText>

      <StoreNote message={message} primaryColor={primaryColor} />

      <ReservationPeriod
        startDate={startDate}
        endDate={endDate}
        locale={locale}
        storeTimezone={storeTimezone}
        storeCountry={storeCountry}
        places={places}
      />

      <ItemsTable
        items={items}
        totals={totals}
        formatCurrency={formatCurrency}
        quantityLabel={tc.quantity}
      />

      <PaymentInstructions
        instructions={paymentInstructions}
        reservationNumber={reservationNumber}
        primaryColor={primaryColor}
        locale={locale}
      />

      <CtaButton
        href={paymentUrl || reservationUrl}
        label={paymentUrl ? messages.proceedPayment : tc.viewReservation}
        primaryColor={primaryColor}
      />

      <FooterNote>
        {termsUrl ? messages.legalAcceptance : messages.contractAvailable}
        <br />
        <Link href={contractUrl} style={legalLink}>
          {messages.viewContract}
        </Link>
        {termsUrl && (
          <>
            {" · "}
            <Link href={termsUrl} style={legalLink}>
              {messages.viewTerms}
            </Link>
          </>
        )}
      </FooterNote>
    </BaseLayout>
  );
}

const legalLink = {
  color: emailTheme.colors.muted,
  textDecoration: "underline",
};

export default RequestAcceptedEmail;

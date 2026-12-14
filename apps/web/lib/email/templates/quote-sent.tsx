import { BaseLayout } from "./base-layout";
import {
  CtaButton,
  EmailHeading,
  EmailText,
  FooterNote,
  ItemsTable,
  ReservationPeriod,
  StoreNote,
  getReservationEmailPlaces,
  getReservationEmailTotals,
  resolveCustomContent,
  type EmailItem,
  type ReservationEmailAmounts,
  type ReservationEmailPlacesSource,
} from "./components";
import { getEmailTranslations, getCurrencyFormatter, type EmailLocale } from "../i18n";
import type { EmailCustomContent } from "@louez/types";

interface QuoteSentEmailProps extends ReservationEmailAmounts, ReservationEmailPlacesSource {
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
  customContent?: EmailCustomContent;
  locale?: EmailLocale;
  currency?: string;
}

export function QuoteSentEmail({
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
  customContent,
  locale = "fr",
  currency = "EUR",
  ...reservation
}: QuoteSentEmailProps) {
  const t = getEmailTranslations(locale);
  const messages = t.quoteSent;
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
        status={{ value: "quote", locale }}
        subtitle={tc.reservationNumber.replace("{number}", reservationNumber)}
      >
        {messages.title}
      </EmailHeading>

      <EmailText>{greeting}</EmailText>

      <EmailText>
        {messages.body.replace("{number}", reservationNumber).replace("{store}", storeName)}
      </EmailText>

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

      <CtaButton href={reservationUrl} label={messages.viewQuote} primaryColor={primaryColor} />

      <FooterNote>{messages.expiry}</FooterNote>
    </BaseLayout>
  );
}

export default QuoteSentEmail;

import { BaseLayout } from "./base-layout";
import {
  Callout,
  CtaButton,
  EmailHeading,
  EmailText,
  ItemsTable,
  PaymentInstructions,
  ReservationPeriod,
  StoreNote,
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

interface ReservationItem extends EmailItem {
  unitPrice: number;
}

interface ReservationConfirmationEmailProps
  extends ReservationEmailAmounts, ReservationEmailPlacesSource {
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
  startDate: Date;
  endDate: Date;
  items: ReservationItem[];
  reservationUrl: string;
  contractSignatureUrl?: string;
  /** How to pay outside online payment, while something is left to pay. */
  paymentInstructions?: EmailPaymentInstructions | null;
  customContent?: EmailCustomContent;
  locale?: EmailLocale;
  currency?: string;
}

export function ReservationConfirmationEmail({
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
  startDate,
  endDate,
  items,
  reservationUrl,
  contractSignatureUrl,
  paymentInstructions,
  customContent,
  locale = "fr",
  currency = "EUR",
  ...reservation
}: ReservationConfirmationEmailProps) {
  const t = getEmailTranslations(locale);
  const messages = t.confirmReservation;
  const tc = t.common;
  const formatCurrency = getCurrencyFormatter(locale, currency);
  const contractSignatureText =
    typeof messages.contractSignature === "string"
      ? messages.contractSignature
      : t.requestAccepted.contractAvailable;
  const contractSignatureLabel =
    typeof messages.signContract === "string"
      ? messages.signContract
      : t.requestAccepted.viewContract;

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

      <CtaButton href={reservationUrl} label={tc.viewReservation} primaryColor={primaryColor} />

      {contractSignatureUrl && (
        <Callout>
          <EmailText style={{ margin: "0" }}>{contractSignatureText}</EmailText>
          <CtaButton
            href={contractSignatureUrl}
            label={contractSignatureLabel}
            primaryColor={primaryColor}
            variant="outline"
            compact
          />
        </Callout>
      )}
    </BaseLayout>
  );
}

export default ReservationConfirmationEmail;

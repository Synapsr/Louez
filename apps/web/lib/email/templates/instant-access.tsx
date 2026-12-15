import { BaseLayout } from "./base-layout";
import {
  CtaButton,
  EmailHeading,
  EmailText,
  FooterNote,
  ItemsTable,
  ReservationPeriod,
  StoreNote,
  type EmailItem,
} from "./components";
import { getEmailTranslations, getCurrencyFormatter, type EmailLocale } from "../i18n";

interface InstantAccessEmailProps {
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
  items: EmailItem[];
  totalAmount: number;
  accessUrl: string;
  showPaymentCta: boolean;
  /** Free text the store owner added when sending this link by hand. */
  additionalMessage?: string | null;
  locale?: EmailLocale;
  currency?: string;
}

export function InstantAccessEmail({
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
  totalAmount,
  accessUrl,
  showPaymentCta,
  additionalMessage,
  locale = "fr",
  currency = "EUR",
}: InstantAccessEmailProps) {
  const t = getEmailTranslations(locale);
  const messages = t.instantAccess;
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
      <EmailHeading subtitle={tc.reservationNumber.replace("{number}", reservationNumber)}>
        {messages.title}
      </EmailHeading>

      <EmailText>{tc.greeting.replace("{name}", customerFirstName)}</EmailText>

      <EmailText>{messages.body.replace("{number}", reservationNumber)}</EmailText>

      <StoreNote message={additionalMessage} primaryColor={primaryColor} />

      <ReservationPeriod
        startDate={startDate}
        endDate={endDate}
        locale={locale}
        storeTimezone={storeTimezone}
        storeCountry={storeCountry}
      />

      <ItemsTable
        items={items}
        totals={[{ label: tc.total, amount: totalAmount, tone: "strong" }]}
        formatCurrency={formatCurrency}
        quantityLabel={tc.quantity}
      />

      {/* Payment notice if unpaid */}
      {showPaymentCta && (
        <EmailText muted small>
          {messages.paymentPending}
        </EmailText>
      )}

      <CtaButton
        href={accessUrl}
        label={showPaymentCta ? messages.viewAndPay : tc.viewReservation}
        primaryColor={primaryColor}
      />

      <FooterNote>{messages.linkValid}</FooterNote>
    </BaseLayout>
  );
}

export default InstantAccessEmail;

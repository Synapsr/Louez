import { Hr, Section } from "@react-email/components";
import { BaseLayout } from "./base-layout";
import {
  CtaButton,
  DetailRow,
  EmailHeading,
  EmailText,
  FooterNote,
  PaymentInstructions,
  Signature,
  StoreNote,
  resolveCustomContent,
  styles,
} from "./components";
import type { EmailCustomContent } from "@louez/types";
import type { PaymentInstructionsText } from "@/lib/reservations/util.payment-instructions";
import { getEmailTranslations, getCurrencyFormatter, type EmailLocale } from "../i18n";

interface PaymentRequestEmailProps {
  storeName: string;
  logoUrl?: string | null;
  primaryColor?: string;
  storeAddress?: string | null;
  storeEmail?: string | null;
  storePhone?: string | null;
  customerFirstName: string;
  reservationNumber: string;
  amount: number;
  /**
   * `stripe`: a payment link with an amount and description, secured notice.
   * `manual`: the store owner asks for payment by hand from a reservation —
   * no payment link exists, the CTA opens the customer's reservation page.
   */
  variant?: "stripe" | "manual";
  description?: string;
  paymentUrl: string;
  /** `manual`: how to pay the store, in its own words. */
  instructions?: PaymentInstructionsText | null;
  customMessage?: string | null;
  /** The store's template for this email: its message goes above the rest. */
  customContent?: EmailCustomContent;
  locale?: EmailLocale;
  currency?: string;
}

export function PaymentRequestEmail({
  storeName,
  logoUrl,
  primaryColor,
  storeAddress,
  storeEmail,
  storePhone,
  customerFirstName,
  reservationNumber,
  amount,
  variant = "stripe",
  description,
  paymentUrl,
  instructions,
  customMessage,
  customContent,
  locale = "fr",
  currency = "EUR",
}: PaymentRequestEmailProps) {
  const t = getEmailTranslations(locale);
  const messages = t.paymentRequest;
  const tc = t.common;
  const formatCurrency = getCurrencyFormatter(locale, currency);
  const isManual = variant === "manual";

  const { greeting, message } = resolveCustomContent(
    customContent,
    { greeting: tc.greeting, signature: "" },
    { name: customerFirstName, number: reservationNumber },
  );

  const body = isManual
    ? messages.manualBody.replace("{number}", reservationNumber)
    : messages.body
        .replace("{storeName}", storeName)
        .replace("{amount}", formatCurrency(amount))
        .replace("{number}", reservationNumber);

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
        status={{ value: "paymentDue", locale }}
        subtitle={tc.reservationNumber.replace("{number}", reservationNumber)}
      >
        {messages.title}
      </EmailHeading>

      <EmailText>{greeting}</EmailText>

      <EmailText>{body}</EmailText>

      <StoreNote message={message} primaryColor={primaryColor} />

      <StoreNote message={customMessage} primaryColor={primaryColor} />

      {/* Payment details */}
      <Section style={styles.card}>
        {!isManual && description && <DetailRow label={messages.description} value={description} />}

        {!isManual && description && <Hr style={styles.hr} />}

        <DetailRow label={messages.amountDue} value={formatCurrency(amount)} emphasis="amount" />
      </Section>

      {isManual && <EmailText>{messages.payPromptly}</EmailText>}

      <PaymentInstructions
        instructions={instructions && { ...instructions, due: amount, currency }}
        reservationNumber={reservationNumber}
        primaryColor={primaryColor}
        locale={locale}
      />

      <CtaButton
        href={paymentUrl}
        label={
          isManual
            ? tc.viewReservation
            : messages.payNow.replace("{amount}", formatCurrency(amount))
        }
        primaryColor={primaryColor}
      />

      {isManual ? (
        <Signature text={tc.seeYouSoon.replace("{storeName}", storeName)} />
      ) : (
        <FooterNote>{messages.securePayment}</FooterNote>
      )}
    </BaseLayout>
  );
}

export default PaymentRequestEmail;

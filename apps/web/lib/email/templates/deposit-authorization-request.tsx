import { Section } from "@react-email/components";
import { BaseLayout } from "./base-layout";
import {
  CtaButton,
  DetailRow,
  EmailHeading,
  EmailText,
  FooterNote,
  StoreNote,
  resolveCustomContent,
  styles,
} from "./components";
import type { EmailCustomContent } from "@louez/types";
import { getEmailTranslations, getCurrencyFormatter, type EmailLocale } from "../i18n";

interface DepositAuthorizationRequestEmailProps {
  storeName: string;
  logoUrl?: string | null;
  primaryColor?: string;
  storeAddress?: string | null;
  storeEmail?: string | null;
  storePhone?: string | null;
  customerFirstName: string;
  reservationNumber: string;
  depositAmount: number;
  authorizationUrl: string;
  /** Who keeps the deposit on the customer's card, by its name. */
  processorName?: string;
  /** Their card only answers for it: nothing is blocked. */
  imprint?: boolean;
  customMessage?: string;
  /** The store's template for this email: its message goes above the rest. */
  customContent?: EmailCustomContent;
  locale?: EmailLocale;
  currency?: string;
}

export function DepositAuthorizationRequestEmail({
  storeName,
  logoUrl,
  primaryColor,
  storeAddress,
  storeEmail,
  storePhone,
  customerFirstName,
  reservationNumber,
  depositAmount,
  authorizationUrl,
  processorName = "Stripe",
  imprint = false,
  customMessage,
  customContent,
  locale = "fr",
  currency = "EUR",
}: DepositAuthorizationRequestEmailProps) {
  const t = getEmailTranslations(locale);
  const messages = t.depositAuthorizationRequest;
  const tc = t.common;
  const formatCurrency = getCurrencyFormatter(locale, currency);

  const { greeting, message } = resolveCustomContent(
    customContent,
    { greeting: tc.greeting, signature: "" },
    { name: customerFirstName, number: reservationNumber },
  );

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

      <EmailText>{greeting}</EmailText>

      <EmailText>
        {messages.body
          .replace("{storeName}", storeName)
          .replace("{amount}", formatCurrency(depositAmount))
          .replace("{number}", reservationNumber)}
      </EmailText>

      <StoreNote message={message} primaryColor={primaryColor} />

      <StoreNote message={customMessage} primaryColor={primaryColor} />

      {/* How it works, condensed */}
      <EmailText small>
        {imprint
          ? `${messages.step1Imprint} · ${messages.step2Imprint}`
          : `${messages.step1} · ${messages.step2}`}
      </EmailText>
      <EmailText small>
        {messages.step3} · {messages.step4}
      </EmailText>

      {/* Deposit details */}
      <Section style={styles.card}>
        <DetailRow label={tc.deposit} value={formatCurrency(depositAmount)} emphasis="amount" />
      </Section>

      {/* CTA */}
      <CtaButton
        href={authorizationUrl}
        label={messages.authorizeNow}
        primaryColor={primaryColor}
      />

      <EmailText small>{messages.linkFallback}</EmailText>
      <EmailText small style={{ wordBreak: "break-all" }}>
        {authorizationUrl}
      </EmailText>

      <FooterNote>{messages.securePayment.replace("{processor}", processorName)}</FooterNote>
    </BaseLayout>
  );
}

export default DepositAuthorizationRequestEmail;

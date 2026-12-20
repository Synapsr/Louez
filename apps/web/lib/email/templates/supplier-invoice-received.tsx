import { Section } from "@react-email/components";

import { BaseLayoutSimple } from "./base-layout-simple";
import { LOUEZ_BRAND_COLOR } from "./components/theme";
import {
  CtaButton,
  DetailRow,
  EmailHeading,
  EmailText,
  FooterNote,
  stripLabelColon,
  styles,
} from "./components";
import { getCurrencyFormatter, getEmailTranslations, type EmailLocale } from "../i18n";

interface SupplierInvoiceReceivedEmailProps {
  storeName: string;
  sellerName: string;
  invoiceNumber: string;
  totalInclTax: string;
  currency: string;
  dashboardUrl: string;
  locale?: EmailLocale;
}

export function SupplierInvoiceReceivedEmail({
  storeName,
  sellerName,
  invoiceNumber,
  totalInclTax,
  currency,
  dashboardUrl,
  locale = "fr",
}: SupplierInvoiceReceivedEmailProps) {
  const messages = getEmailTranslations(locale).supplierInvoiceReceived;
  const formatCurrency = getCurrencyFormatter(locale, currency);

  return (
    <BaseLayoutSimple preview={messages.subject} locale={locale}>
      <EmailHeading>{messages.title}</EmailHeading>

      <EmailText>{messages.body.replace("{storeName}", storeName)}</EmailText>

      <Section style={styles.card}>
        <DetailRow label={stripLabelColon(messages.seller)} value={sellerName} />
        <DetailRow label={stripLabelColon(messages.number)} value={invoiceNumber} />
        <DetailRow
          label={stripLabelColon(messages.total)}
          value={formatCurrency(Number(totalInclTax))}
        />
      </Section>

      <CtaButton href={dashboardUrl} label={messages.cta} primaryColor={LOUEZ_BRAND_COLOR} />

      <FooterNote>{messages.footer}</FooterNote>
    </BaseLayoutSimple>
  );
}

export default SupplierInvoiceReceivedEmail;

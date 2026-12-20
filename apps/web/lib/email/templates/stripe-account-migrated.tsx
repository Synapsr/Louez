import { BaseLayoutSimple } from "./base-layout-simple";
import { LOUEZ_BRAND_COLOR } from "./components/theme";
import { CtaButton, EmailHeading, EmailText } from "./components";
import { getEmailTranslations, type EmailLocale } from "../i18n";

interface StripeAccountMigratedEmailProps {
  storeName: string;
  /** Stripe pays the new account out already; else it still checks the bank account. */
  payoutsEnabled: boolean;
  /** The store's payment settings in the dashboard. */
  ctaUrl: string;
  locale?: EmailLocale;
}

/**
 * Store-owner notice, sent once: the store moved from an account the platform manages
 * to a Standard Stripe account of its own, which takes its new payments from now on.
 * Stripe holds a new account's first payout a while, and may still have to check the
 * bank account (lib/stores/stripe-account-migration-effects.ts).
 */
export function StripeAccountMigratedEmail({
  storeName,
  payoutsEnabled,
  ctaUrl,
  locale = "fr",
}: StripeAccountMigratedEmailProps) {
  const t = getEmailTranslations(locale).stripeAccountMigrated;

  return (
    <BaseLayoutSimple preview={t.subject.replace("{storeName}", storeName)} locale={locale}>
      <EmailHeading>{t.title}</EmailHeading>

      <EmailText>{t.firstPayout}</EmailText>

      {!payoutsEnabled && <EmailText>{t.payoutsPending}</EmailText>}

      <CtaButton href={ctaUrl} label={t.cta} primaryColor={LOUEZ_BRAND_COLOR} />
    </BaseLayoutSimple>
  );
}

export default StripeAccountMigratedEmail;

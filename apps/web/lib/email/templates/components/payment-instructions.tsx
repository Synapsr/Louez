import type { PaymentInstructionsText } from "@/lib/reservations/util.payment-instructions";

import { getCurrencyFormatter, getEmailTranslations, type EmailLocale } from "../../i18n";
import { Callout } from "./callout";
import { CtaButton } from "./cta-button";
import { EmailText } from "./email-text";

/** The store's payment instructions, with the amount they are for. */
export interface EmailPaymentInstructions extends PaymentInstructionsText {
  due: number;
  currency: string;
}

interface PaymentInstructionsProps {
  instructions?: EmailPaymentInstructions | null;
  reservationNumber: string;
  primaryColor?: string;
  locale: EmailLocale;
}

/**
 * How to pay the store outside online payment, in its own words, for an e-mail that leaves
 * something to pay. The button names the site it opens.
 */
export function PaymentInstructions({
  instructions,
  reservationNumber,
  primaryColor,
  locale,
}: PaymentInstructionsProps) {
  if (!instructions) return null;
  const messages = getEmailTranslations(locale).paymentInstructions;
  const amount = getCurrencyFormatter(locale, instructions.currency)(instructions.due);

  return (
    <Callout>
      <EmailText bold style={{ margin: "0" }}>
        {messages.title.replace("{amount}", amount)}
      </EmailText>
      {instructions.text && (
        <EmailText style={{ margin: "8px 0 0 0", whiteSpace: "pre-line" }}>
          {instructions.text}
        </EmailText>
      )}
      <EmailText small style={{ margin: "8px 0 0 0" }}>
        {messages.reference.replace("{number}", reservationNumber)}
      </EmailText>
      {instructions.link && (
        <CtaButton
          href={instructions.link.url}
          label={messages.payOn.replace("{site}", instructions.link.site)}
          primaryColor={primaryColor}
          variant="outline"
          compact
        />
      )}
    </Callout>
  );
}

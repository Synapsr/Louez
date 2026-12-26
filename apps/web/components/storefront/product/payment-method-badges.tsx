"use client";

import { Lock } from "lucide-react";
import { useTranslations } from "next-intl";

import { cn } from "@louez/utils";

import { useStripeCheckout } from "@/contexts/store-context";

interface PaymentMethodBadgesProps {
  /** Show a quiet "Secure payment" micro-caption with lock icon above the badges. */
  showSecureLabel?: boolean;
  className?: string;
}

const BADGE_CLASS_NAME =
  "inline-flex h-7 items-center justify-center corner-s edge-s border-border bg-background px-m text-foreground";

/**
 * Lightweight vector badges for the online payment methods Stripe accepts on
 * the storefront (Visa, Mastercard, Apple Pay, Google Pay). A store on another
 * processor shows none: which means its page offers is set there.
 */
export const PaymentMethodBadges = ({
  showSecureLabel = false,
  className,
}: PaymentMethodBadgesProps) => {
  const t = useTranslations("storefront.product");
  const stripeCheckout = useStripeCheckout();

  const badges = stripeCheckout && (
    <ul
      aria-label={t("acceptedPaymentMethods")}
      className={cn(
        "flex flex-wrap items-center justify-center gap-s",
        !showSecureLabel && className,
      )}
      data-slot="payment-method-badges"
    >
      <li className={BADGE_CLASS_NAME}>
        <svg
          width="34"
          height="12"
          viewBox="0 0 48 16"
          fill="none"
          role="img"
          aria-label="Visa"
          className="h-3 w-auto text-[#1434CB] dark:text-[#6B8CFF]"
        >
          <path
            d="M19.9 1.6L16.2 14.4H13.1L16.8 1.6H19.9ZM33.5 9.9L35.1 5.4L36 9.9H33.5ZM37 14.4H39.9L37.4 1.6H34.7C34.1 1.6 33.5 2 33.3 2.6L28.4 14.4H31.7L32.4 12.5H36.5L37 14.4ZM28.7 10.2C28.7 6.8 24 6.6 24 5.1C24 4.6 24.5 4.1 25.5 4C26 3.9 27.4 3.9 28.9 4.6L29.5 1.9C28.7 1.6 27.6 1.3 26.3 1.3C23.1 1.3 20.9 3 20.9 5.4C20.9 7.2 22.5 8.2 23.7 8.8C24.9 9.4 25.3 9.8 25.3 10.3C25.3 11.1 24.3 11.5 23.4 11.5C21.8 11.5 20.9 11.1 20.1 10.7L19.5 13.5C20.3 13.9 21.8 14.2 23.3 14.2C26.7 14.2 28.7 12.6 28.7 10.2ZM14.6 1.6L9.5 14.4H6.2L3.7 4.2C3.5 3.5 3.4 3.3 2.9 3C2 2.5 0.6 2.1 0 1.9L0.1 1.6H5.4C6.1 1.6 6.7 2.1 6.9 2.9L8.2 9.8L11.4 1.6H14.6Z"
            fill="currentColor"
          />
        </svg>
      </li>
      <li className={BADGE_CLASS_NAME}>
        <svg
          width="26"
          height="16"
          viewBox="0 0 28 18"
          fill="none"
          role="img"
          aria-label="Mastercard"
          className="h-3.5 w-auto"
        >
          <circle cx="10.5" cy="9" r="6.5" fill="#EB001B" />
          <circle cx="17.5" cy="9" r="6.5" fill="#F79E1B" />
          <path d="M14 3.9A6.5 6.5 0 0 0 14 14.1A6.5 6.5 0 0 0 14 3.9Z" fill="#FF5F00" />
        </svg>
      </li>
      <li className={BADGE_CLASS_NAME}>
        <svg
          width="36"
          height="14"
          viewBox="0 0 46 18"
          fill="none"
          role="img"
          aria-label="Apple Pay"
          className="h-3.5 w-auto"
        >
          <path
            d="M9.6 4.7C10.2 4 10.6 3.1 10.5 2.1C9.6 2.1 8.6 2.7 8 3.4C7.5 4 7 4.9 7.1 5.9C8.1 6 9 5.4 9.6 4.7ZM10.5 6.1C9.2 6 8 6.8 7.4 6.8C6.7 6.8 5.8 6.1 4.8 6.2C3.5 6.2 2.2 7 1.5 8.2C0.1 10.6 1.1 14.2 2.5 16.1C3.1 17 3.9 18 4.9 18C5.9 18 6.2 17.3 7.4 17.3C8.5 17.3 8.9 18 9.9 18C10.9 18 11.6 17.1 12.2 16.1C12.9 15 13.3 14 13.3 13.9C13.3 13.9 11.2 13.1 11.2 10.7C11.2 8.7 12.8 7.8 12.9 7.7C11.9 6.3 10.6 6.1 10.5 6.1Z"
            fill="currentColor"
          />
          <text
            x="17"
            y="14"
            fill="currentColor"
            fontFamily="system-ui, -apple-system, sans-serif"
            fontSize="11.5"
            fontWeight="600"
            letterSpacing="-0.2"
          >
            Pay
          </text>
        </svg>
      </li>
      <li className={BADGE_CLASS_NAME}>
        <svg
          width="38"
          height="14"
          viewBox="0 0 48 18"
          fill="none"
          role="img"
          aria-label="Google Pay"
          className="h-3.5 w-auto"
        >
          <path
            d="M12.6 9.2C12.6 8.8 12.6 8.4 12.5 8H7.2V10.3H10.3C10.2 11 9.7 11.7 9.1 12.1V13.6H11C12.1 12.6 12.6 11 12.6 9.2Z"
            fill="#4285F4"
          />
          <path
            d="M7.2 14.7C8.7 14.7 10 14.2 11 13.6L9.1 12.1C8.6 12.5 8 12.7 7.2 12.7C5.7 12.7 4.5 11.7 4 10.4H2.1V11.9C3.1 13.6 5 14.7 7.2 14.7Z"
            fill="#34A853"
          />
          <path
            d="M4 10.4C3.9 10 3.8 9.5 3.8 9C3.8 8.5 3.9 8 4 7.6V6.1H2.1C1.7 7 1.5 8 1.5 9C1.5 10 1.7 11 2.1 11.9L4 10.4Z"
            fill="#FBBC05"
          />
          <path
            d="M7.2 5.3C8 5.3 8.8 5.6 9.3 6.1L11 4.5C10 3.6 8.7 3.1 7.2 3.1C5 3.1 3.1 4.2 2.1 6.1L4 7.6C4.5 6.3 5.7 5.3 7.2 5.3Z"
            fill="#EA4335"
          />
          <text
            x="16"
            y="13.5"
            fill="currentColor"
            fontFamily="system-ui, -apple-system, sans-serif"
            fontSize="11"
            fontWeight="600"
            letterSpacing="-0.2"
          >
            Pay
          </text>
        </svg>
      </li>
    </ul>
  );

  if (!showSecureLabel) {
    return badges;
  }

  return (
    <div className={cn("flex flex-col items-center gap-s", className)}>
      <p className="inline-flex items-center gap-xs text-body-s text-muted-foreground">
        <Lock aria-hidden="true" className="size-3 shrink-0" />
        <span>{t("securePaymentLabel")}</span>
      </p>
      {badges}
    </div>
  );
};

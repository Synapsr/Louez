"use client";

import { Elements } from "@stripe/react-stripe-js";
import { loadStripe, type Stripe, type StripeElementLocale } from "@stripe/stripe-js";
import { useQuery } from "@tanstack/react-query";
import { InfoIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { Alert, AlertDescription, Skeleton } from "@louez/ui";

import { createDepositPaymentIntent } from "./actions";
import { DepositAmount } from "./deposit-amount";
import { DepositPaymentFields } from "./deposit-payment-fields";
import { DEPOSIT_ERROR_KEYS } from "./util.deposit-error-keys";

interface DepositFormProps {
  slug: string;
  reservationId: string;
  token: string;
  depositAmount: number;
  currency: string;
  stripePublishableKey: string;
  locale: StripeElementLocale;
  theme: { primaryColor: string; mode: "light" | "dark" } | null;
}

// One Stripe.js instance per connected account for the life of the page:
// re-renders and re-mounts reuse it instead of loading the script again.
const stripePromises = new Map<string, Promise<Stripe | null>>();

const getStripePromise = (publishableKey: string, stripeAccountId: string) => {
  const key = `${publishableKey}:${stripeAccountId}`;
  const existing = stripePromises.get(key);
  if (existing) {
    return existing;
  }
  const created = loadStripe(publishableKey, { stripeAccount: stripeAccountId });
  stripePromises.set(key, created);
  return created;
};

/** Stripe Elements follows the store theme: primary colour, mode, control radius. */
const buildAppearance = (theme: DepositFormProps["theme"]) => ({
  theme: theme?.mode === "dark" ? ("night" as const) : ("stripe" as const),
  variables: {
    colorPrimary: theme?.primaryColor,
    borderRadius: "8px",
    fontFamily: "Inter, system-ui, sans-serif",
    fontSizeBase: "16px",
  },
});

/**
 * Deposit hold form: amount, one info line, Stripe Elements, on the connected
 * account the intent was created on. The intent is created once per page; the
 * fields and the submit live in `DepositPaymentFields`.
 */
export const DepositForm = ({
  slug,
  reservationId,
  token,
  depositAmount,
  currency,
  stripePublishableKey,
  locale,
  theme,
}: DepositFormProps) => {
  const t = useTranslations("storefront.authorizeDeposit");
  const intent = useQuery({
    queryKey: ["storefront", "deposit-intent", slug, reservationId, token],
    queryFn: () => createDepositPaymentIntent({ slug, reservationId, token }),
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  const intentError = intent.isError
    ? t("paymentInitError")
    : intent.data && !intent.data.ok
      ? t(DEPOSIT_ERROR_KEYS[intent.data.error])
      : null;

  return (
    <div className="flex flex-col gap-xl">
      <DepositAmount amount={depositAmount} />

      <Alert>
        <InfoIcon className="size-4" />
        <AlertDescription>{t("infoBox")}</AlertDescription>
      </Alert>

      {intent.isPending ? (
        <div className="flex flex-col gap-l" aria-busy>
          <Skeleton className="h-11 w-full corner-m" />
          <Skeleton className="h-11 w-full corner-m" />
          <Skeleton className="h-12 w-full corner-m" />
        </div>
      ) : intentError ? (
        <Alert variant="error">
          <AlertDescription>{intentError}</AlertDescription>
        </Alert>
      ) : intent.data?.ok ? (
        <Elements
          stripe={getStripePromise(stripePublishableKey, intent.data.stripeAccountId)}
          options={{
            clientSecret: intent.data.clientSecret,
            appearance: buildAppearance(theme),
            locale,
          }}
        >
          <DepositPaymentFields
            slug={slug}
            reservationId={reservationId}
            token={token}
            depositAmount={depositAmount}
            currency={currency}
          />
        </Elements>
      ) : null}
    </div>
  );
};

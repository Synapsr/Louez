import type { ReactNode } from "react";

import { getLocale } from "next-intl/server";

import type { PlanOfferView } from "@louez/api/contracts/billing";

import { serverApi } from "@/lib/api/server-api";
import { currencyExponent } from "@/lib/billing-sync/money";
import { formatMinor, formatPeriod } from "@/lib/billing/billing-format";
import { isBillingEnabled } from "@/lib/billing/mode";
import { log } from "@/lib/evlog";

import { HomeNextStepViewed } from "./home-next-step-viewed";
import { PlanOfferCard, type PlanOfferCardProps } from "./plan-offer-card";

/**
 * The card's figures written out in `locale`, shared with the development
 * preview (components/dev/home-card-preview-card.tsx).
 */
export const planOfferCardProps = (
  offer: PlanOfferView,
  locale: string,
): Omit<PlanOfferCardProps, "countShown"> => {
  const money = (minor: number) => formatMinor(minor, offer.currency, locale);
  const rounded = (minor: number) =>
    new Intl.NumberFormat(locale, {
      style: "currency",
      currency: offer.currency,
      maximumFractionDigits: 0,
    }).format(minor / 10 ** currencyExponent(offer.currency));
  return {
    offer,
    planName: offer.plan === "pro" ? "Pro" : "Ultra",
    source: offer.source,
    period: offer.period,
    month: formatPeriod(offer.month, locale),
    paid: money(offer.paidMinor),
    price: money(offer.planPriceMinor),
    priceWithVat: offer.vatRateBps > 0 ? money(offer.thresholdMinor) : null,
    vatRate: new Intl.NumberFormat(locale, {
      style: "percent",
      maximumFractionDigits: 2,
    }).format(offer.vatRateBps / 10_000),
    savings: money(offer.savingsMinor),
    // The card's figures, read at a glance: the title's saving and the vignette's two bars.
    savingsRounded: rounded(offer.savingsMinor),
    paidRounded: rounded(offer.paidMinor),
    planPriceRounded: rounded(offer.thresholdMinor),
    // What the plan costs, VAT included, against what the store paid: the vignette's short bar.
    planShare: offer.paidMinor > 0 ? Math.min(1, offer.thresholdMinor / offer.paidMinor) : 1,
  };
};

/**
 * The home's offer of a plan that would have cost the store less than what it paid
 * Louez (lib/billing/plan-offer.ts). Rendered inside a Suspense boundary: the billing
 * service's figures never hold the home back. Without an offer, or on a failed read,
 * it shows `fallback`: the next card in line (util.next-step.ts).
 */
export async function PlanOfferSection({ fallback = null }: { fallback?: ReactNode }) {
  if (!isBillingEnabled()) return fallback;
  let offer;
  try {
    ({ offer } = await (await serverApi()).billing.getPlanOffer({}));
  } catch (error) {
    log.warn("billing", `plan offer card not shown: ${String(error)}`);
    return fallback;
  }
  if (!offer) return fallback;

  return (
    <>
      <HomeNextStepViewed step="planOffer" />
      <PlanOfferCard {...planOfferCardProps(offer, await getLocale())} />
    </>
  );
}

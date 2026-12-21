import { currencyMinorDigits } from "@louez/utils";

import type { VisiblePlanTerms } from "@/lib/billing/plan-terms";

/** Present the checkout quote, with the percentage applied in minor units. */
export function offerPrice({ quote, percentOff }: VisiblePlanTerms) {
  if (!quote) return 0;
  const amount = BigInt(quote.amountMinor);
  const discount = (amount * BigInt(percentOff) + BigInt(50)) / BigInt(100);
  return Number(amount - discount) / 10 ** (currencyMinorDigits(quote.currency) ?? 2);
}

export function proposalFor(offer: VisiblePlanTerms | null, planSlug: string, yearly: boolean) {
  return offer &&
    (offer.state === "available" || offer.state === "checkout") &&
    offer.slug === planSlug &&
    offer.interval === (yearly ? "yearly" : "monthly")
    ? offer
    : null;
}

/** Never relabel a quote in another currency or silently fall back to a higher price. */
export function cardPrice(
  offer: VisiblePlanTerms | null,
  planSlug: string,
  yearly: boolean,
  currency: string,
  amount: number | null,
  defaultPercent: number,
) {
  const proposal = proposalFor(offer, planSlug, yearly);
  const stale = Boolean(
    proposal &&
    (proposal.quote?.currency !== currency.toUpperCase() ||
      amount !== offerPrice({ ...proposal, percentOff: 0 })),
  );
  const disabled = stale || amount === null || (offer?.state === "checkout" && !proposal);
  const percent = proposal?.percentOff ?? defaultPercent;
  const price =
    stale || amount === null
      ? null
      : proposal
        ? offerPrice(proposal)
        : percent
          ? Math.round(amount * (1 - percent / 100))
          : amount;
  return { proposal, stale, disabled, percent, price };
}

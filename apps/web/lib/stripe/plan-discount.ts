import type Stripe from "stripe";
import type { CheckoutTerms } from "@/lib/billing/plan-terms";
import { stripe } from "./client";

/** Re-read the exact recurring price. A changed price needs a fresh proposal.
 * A one-use coupon is scoped to the product, including after a plan change. */
export async function planDiscount(storeId: string, offer: CheckoutTerms, priceId: string) {
  const { terms, version } = offer;
  const { quote, interval, months, percentOff } = terms;
  if (!quote || percentOff === 100) return null;
  const price = await stripe.prices.retrieve(priceId, { expand: ["currency_options"] });
  const currency = quote.currency.toLowerCase();
  const amount =
    price.currency === currency
      ? price.unit_amount
      : price.currency_options?.[currency]?.unit_amount;
  if (
    !price.active ||
    amount !== quote.amountMinor ||
    price.recurring?.interval_count !== 1 ||
    price.recurring.interval !== (interval === "monthly" ? "month" : "year") ||
    typeof price.product !== "string"
  )
    return null;
  if (percentOff === 0) return { coupon: undefined };
  const coupon = await stripe.coupons.create(
    {
      percent_off: percentOff,
      ...(months === null
        ? { duration: "forever" as const }
        : { duration: "repeating" as const, duration_in_months: months }),
      applies_to: { products: [price.product] },
      max_redemptions: 1,
    },
    { idempotencyKey: `plan-terms-${storeId}-${version}-${priceId}` },
  );
  return { coupon: coupon.id };
}

/**
 * Offers apply to a single price. In particular a monthly discount must never
 * reduce an entire year when both prices use the same product. Keep unrelated
 * discounts, and leave the current phase untouched on a deferred change.
 */
export function discountsForNewPrice(
  subscription: Pick<Stripe.Subscription, "metadata" | "discounts">,
  priceId: string,
) {
  const { planTermsCoupon, planTermsPrice } = subscription.metadata;
  if (!planTermsCoupon || planTermsPrice === priceId) return undefined;
  const keep: Array<{ discount: string }> = [];
  for (const discount of subscription.discounts) {
    // Stripe expands all subscription discounts in currentHeldSubscription.
    if (typeof discount === "string") throw new Error("Missing subscription discount details");
    const coupon = discount.source.coupon;
    if ((typeof coupon === "string" ? coupon : coupon?.id) !== planTermsCoupon)
      keep.push({ discount: discount.id });
  }
  return keep.length ? keep : ("" as const);
}

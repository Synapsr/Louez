import { revalidatePath } from "next/cache";

import { eq } from "drizzle-orm";

import { platformAdminSettingsErrors } from "@louez/api/contracts/platform-admin-settings";
import type { PlatformAdminSettingsPort } from "@louez/api/platform/ports/platform-admin-settings";
import { db, markSubscriptionRow, stores, subscriptions } from "@louez/db";

import { syncPlanSoon } from "@/lib/billing-sync/plan-sync-soon";
import { isBillingEnabled } from "@/lib/billing/mode";
import { endPlanTerms } from "@/lib/billing/plan-terms";
import { ensureSubscriptionRow } from "@/lib/pay-as-you-go/pricing-lock";
import { buildAdminBillingPatch } from "@/lib/pay-as-you-go/pricing-lock-core";
import { lockPlanInForce } from "@/lib/plan-limits";
import { createStoreCoupon } from "@/lib/stripe/coupons";

type Update = PlatformAdminSettingsPort["update"];

/**
 * The Stripe coupon of the discount asked for: the store's own while the
 * discount is unchanged, a new one when it changed, none without a discount.
 */
async function couponFor(
  store: Parameters<Update>[0],
  { discountPercent, discountDurationMonths }: Parameters<Update>[1],
): Promise<string | null> {
  if (discountPercent === 0) return null;
  const discountChanged =
    discountPercent !== store.discountPercent ||
    discountDurationMonths !== store.discountDurationMonths;
  if (!discountChanged) return store.stripeCouponId;
  try {
    return await createStoreCoupon({
      storeId: store.id,
      percentOff: discountPercent,
      durationMonths: discountDurationMonths,
    });
  } catch (error) {
    console.error("Failed to create Stripe coupon:", error);
    throw platformAdminSettingsErrors.couponFailed();
  }
}

/** What platform staff set on a store (packages/api routers/dashboard/platform-admin.ts). */
export const platformAdminSettingsPort: PlatformAdminSettingsPort = {
  update: async (store, input) => {
    // Every setting on this page (trial, discount coupon, billing mode, pricing, free
    // reservations) belongs to platform billing: refuse rather than half-save it.
    if (!isBillingEnabled()) throw platformAdminSettingsErrors.billingOff();

    const { trialDays, discountPercent, discountDurationMonths, loaded, ...billing } = input;
    // A network side effect, kept out of the database transaction below.
    const stripeCouponId = await couponFor(store, input);

    // Persist trial/discount (stores) and billing mode/pricing (subscriptions) atomically.
    const planChanged = await db.transaction(async (tx) => {
      await tx
        .update(stores)
        .set({
          trialDays,
          discountPercent,
          discountDurationMonths,
          stripeCouponId,
          updatedAt: new Date(),
        })
        .where(eq(stores.id, store.id));

      const existing = await tx.query.subscriptions.findFirst({
        where: eq(subscriptions.storeId, store.id),
        columns: { payAsYouGoConfig: true },
      });
      // A store without a row gets one with the pricing it already pays.
      await ensureSubscriptionRow(tx, store.id);
      const planBefore = await lockPlanInForce(tx, store.id);

      const patch = buildAdminBillingPatch({
        submitted: billing,
        loaded,
        stored: existing ?? null,
      });
      if (Object.keys(patch).length > 0) {
        await tx
          .update(subscriptions)
          .set({ ...patch, updatedAt: new Date() })
          .where(eq(subscriptions.storeId, store.id));
      }
      if (patch.billingMode === "pay_as_you_go") {
        await endPlanTerms(tx, store.id, "pay_as_you_go");
      }
      // Trial, discount and the subscription row make the store's legacy_store snapshot;
      // the row's billing mode also makes its store snapshot's plan.
      await markSubscriptionRow(tx, store.id);
      // Of these settings, only the billing mode can change the plan in force.
      return (await lockPlanInForce(tx, store.id)) !== planBefore;
    });
    if (planChanged) syncPlanSoon(store.id);

    revalidatePath("/dashboard/settings/admin");
    revalidatePath("/dashboard/settings/subscription");
  },
};

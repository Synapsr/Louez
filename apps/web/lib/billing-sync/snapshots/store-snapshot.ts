import { and, count, desc, eq, sql } from "drizzle-orm";

import {
  aiCredits,
  isCreditSyncEnabled,
  smsCredits,
  smsLogs,
  storeCreditGrants,
  storeLegalProfiles,
  storeMarketplaceChannels,
  storeMembers,
  storePlanTerms,
  stores,
  subscriptions,
} from "@louez/db";

import { normalizeCurrency } from "@louez/utils";
import { env } from "@/env";
import { owesPrepaidCredit } from "@/lib/sms/credit-source";
import { receipt, accessExpired } from "../plan-terms";
import { type PlanRow, planInForce, storePlanOfRow } from "@/lib/plan-limits";

import type { BuiltSnapshot, SnapshotKey, SnapshotReader } from "./build-snapshot";
import {
  type SnapshotChecks,
  compareCodeUnits,
  countryOrNull,
  snapshotChecks,
} from "./snapshot-checks";
import type { StorePlanSnapshot, StoreSnapshotData } from "./snapshot-data";

// openapi.yaml StoreSnapshotV1. No store name, contact or legal identity (README §11,
// Q2): the slug, ids, settings codes, Connect and marketplace facts, and the Louez plan.

const MAX_OWNERS = 50;

/** Read the receipt and both prepaid pockets together. Sent SMS still waiting
 * for their debit count against the store's available balance. */
async function creditBalances(db: SnapshotReader, storeId: string) {
  const committed = db
    .select({ count: count() })
    .from(smsLogs)
    .where(and(eq(smsLogs.storeId, storeId), owesPrepaidCredit()));
  const [row] = await db
    .select({
      smsBalance: smsCredits.balance,
      smsCommitted: sql<number>`(${committed})`.mapWith(Number),
      aiMicro: aiCredits.balanceMicro,
      grantId: storeCreditGrants.id,
      version: storeCreditGrants.version,
    })
    .from(stores)
    .leftJoin(smsCredits, eq(smsCredits.storeId, stores.id))
    .leftJoin(aiCredits, eq(aiCredits.storeId, stores.id))
    .leftJoin(storeCreditGrants, eq(storeCreditGrants.storeId, stores.id))
    .where(eq(stores.id, storeId))
    .orderBy(desc(storeCreditGrants.version))
    .limit(1);
  if (!row) return undefined;
  return {
    smsBalance: row.smsBalance ?? 0,
    smsCommitted: row.smsCommitted,
    aiMicro: row.aiMicro ?? 0,
    lastGrant: row.grantId && row.version ? { id: row.grantId, version: row.version } : null,
  };
}

/** The plan in force on the store's row (planInForce, README §8.7), or null. */
function planSnapshot(
  checks: SnapshotChecks,
  row: (PlanRow & { readonly stripeCustomerId: string | null }) | null,
): StorePlanSnapshot | null {
  if (!planInForce(row)) return null;
  if (row.planSlug !== "pro" && row.planSlug !== "ultra")
    return checks.fail(`plan ${row.planSlug} is not one the contract knows`);
  return {
    slug: row.planSlug,
    status: row.status,
    stripeCustomerId: checks.textOrNull("plan.stripeCustomerId", row.stripeCustomerId || null, 255),
  };
}

export async function buildStoreSnapshot(
  db: SnapshotReader,
  key: SnapshotKey,
): Promise<BuiltSnapshot<StoreSnapshotData>> {
  const checks = snapshotChecks(`store ${key.storeId}`);
  if (key.aggregateId !== key.storeId)
    checks.fail(`aggregate id ${key.aggregateId} is not the store id`);

  const [store] = await db
    .select({
      slug: stores.slug,
      createdAt: stores.createdAt,
      onboardingCompleted: stores.onboardingCompleted,
      settings: stores.settings,
      stripeAccountId: stores.stripeAccountId,
      stripeChargesEnabled: stores.stripeChargesEnabled,
      stripeOnboardingComplete: stores.stripeOnboardingComplete,
      referredByStoreId: stores.referredByStoreId,
      referredByUserId: stores.referredByUserId,
      signupOrigin: stores.signupOrigin,
    })
    .from(stores)
    .where(eq(stores.id, key.storeId))
    .limit(1);
  if (!store) return { kind: "missing" };

  const owners = await db
    .select({ userId: storeMembers.userId })
    .from(storeMembers)
    .where(and(eq(storeMembers.storeId, key.storeId), eq(storeMembers.role, "owner")));
  checks.limit("ownerUserIds", owners.length, MAX_OWNERS);

  const [legalProfile] = await db
    .select({
      country: storeLegalProfiles.country,
      invoicingEnabled: storeLegalProfiles.invoicingEnabled,
    })
    .from(storeLegalProfiles)
    .where(eq(storeLegalProfiles.storeId, key.storeId))
    .limit(1);

  const [channel] = await db
    .select({
      status: storeMarketplaceChannels.status,
      publishedAt: storeMarketplaceChannels.publishedAt,
      cohortRank: storeMarketplaceChannels.cohortRank,
      lifetimeFeeWaiverAt: storeMarketplaceChannels.lifetimeFeeWaiverAt,
    })
    .from(storeMarketplaceChannels)
    .where(eq(storeMarketplaceChannels.storeId, key.storeId))
    .limit(1);

  const [subscription] = await db
    .select({
      billingMode: subscriptions.billingMode,
      planSlug: subscriptions.planSlug,
      status: subscriptions.status,
      stripeSubscriptionId: subscriptions.stripeSubscriptionId,
      stripeCustomerId: subscriptions.stripeCustomerId,
    })
    .from(subscriptions)
    .where(eq(subscriptions.storeId, key.storeId))
    .limit(1);

  const [terms] =
    env.BILLING_PLAN_OFFERS === "true"
      ? await db.select().from(storePlanTerms).where(eq(storePlanTerms.storeId, key.storeId))
      : [];
  const base = storePlanOfRow(
    !subscription?.stripeSubscriptionId && accessExpired(terms, new Date()) ? null : subscription,
  );
  const featurePlan = base.slug === "pro" || base.slug === "ultra" ? base.slug : "pay_as_you_go";
  const settings = store.settings;
  const timezone = typeof settings?.timezone === "string" ? settings.timezone : null;
  const data: StoreSnapshotData = {
    deleted: false,
    slug: checks.text("slug", store.slug, 100),
    createdAt: checks.timestamp("createdAt", store.createdAt),
    onboardingCompleted: store.onboardingCompleted ?? false,
    currency: normalizeCurrency(settings?.currency),
    country: countryOrNull(settings?.country),
    timezone: checks.textOrNull("timezone", timezone, 64),
    ownerUserIds: [...new Set(owners.map((owner) => owner.userId))].sort(compareCodeUnits),
    // The legal entity's country counts once the store invoices from Louez.
    legalCountry: legalProfile?.invoicingEnabled ? countryOrNull(legalProfile.country) : null,
    stripeConnect: {
      accountId: store.stripeAccountId,
      chargesEnabled: store.stripeChargesEnabled ?? false,
      onboardingComplete: store.stripeOnboardingComplete ?? false,
    },
    marketplace: {
      status: channel?.status ?? null,
      firstPublishedAt: checks.timestampOrNull(
        "marketplace.firstPublishedAt",
        channel?.publishedAt ?? null,
      ),
      cohortRank: checks.positiveOrNull("marketplace.cohortRank", channel?.cohortRank ?? null),
      lifetimeFeeWaiverAt: checks.timestampOrNull(
        "marketplace.lifetimeFeeWaiverAt",
        channel?.lifetimeFeeWaiverAt ?? null,
      ),
    },
    referral: {
      referredByStoreId: store.referredByStoreId,
      referredByUserId: store.referredByUserId,
      signupOrigin: checks.textOrNull("referral.signupOrigin", store.signupOrigin, 32),
    },
    finalReservations: null,
    plan: planSnapshot(checks, subscription ?? null),
    ...(isCreditSyncEnabled() ? { credits: await creditBalances(db, key.storeId) } : {}),
    ...(env.BILLING_PLAN_OFFERS === "true" || env.BILLING_EXTRA_FEATURES === "true"
      ? { featurePlan }
      : {}),
    ...(env.BILLING_PLAN_OFFERS === "true" ? { planOffer: receipt(terms) } : {}),
  };
  return { kind: "snapshot", data };
}

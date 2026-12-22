/** The store's referrals, as the hub's pages and the reward nudge (`referral.getRewardSummary`) read them. */

import { and, eq, inArray } from 'drizzle-orm';

import { db } from '@louez/db';
import { referralRewards, stores, subscriptions } from '@louez/db';

import { legacyBillingApplies } from '@/lib/billing/policy';
import { priceForLocationIndex } from '@/lib/pay-as-you-go/config';
import { getStoreBilling } from '@/lib/pay-as-you-go/metering';
import { getReferralProgramConfig } from '@/lib/referral/defaults';
import { buildReferralUrl } from '@/lib/referral/link';
import type { ReferralRewardKind } from '@/lib/referral/reward';
import { getCurrentStore } from '@/lib/store-context';
import { generateReferralCode } from '@louez/utils/referral-code';

export interface ReferralData {
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  joinedAt: Date;
  planSlug: string;
  subscriptionStatus: string;
  /** Whether this referral reached its Qualifying Event and paid out a Referrer Reward. */
  rewarded: boolean;
}

export interface ReferralStats {
  total: number;
  /** Referrals that reached the Qualifying Event (a Referrer Reward was granted). */
  qualified: number;
  thisMonth: number;
  /** Free reservations earned across all granted rewards. */
  freeReservationsEarned: number;
  /** Monetary value of everything earned (free reservations × tariff + euro credits), in cents. */
  rewardValueCents: number;
  /** Free reservations still available on this store (welcome allowance + earned − used). */
  freeReservationsRemaining: number;
  /** Indicative euro value of the remaining free reservations, in cents. */
  freeReservationsRemainingValueCents: number;
  currency: string;
}

export interface ReferralProgramSummary {
  /** Free reservations the Referrer earns per qualified referral. */
  referrerReward: number;
  /**
   * The program's welcome reward for a Referred Store, for analytics only: a store the
   * billing service bills gets none (insertNewStoreSubscription).
   */
  referredReward: number;
  /** Indicative euro value of the Referrer Reward (count × entry-tier tariff), in cents. */
  rewardValueCents: number;
  /** How the current Referrer will actually receive the reward. */
  referrerRewardKind: ReferralRewardKind;
  /** Minimum online payment a referred store must take to unlock the Referrer Reward, in cents. */
  minQualifyingAmountCents: number;
  currency: string;
}

export async function getReferralData(): Promise<{
  storeId: string;
  referrals: ReferralData[];
  stats: ReferralStats;
  program: ReferralProgramSummary;
  referralUrl: string;
  referralCode: string;
} | null> {
  const store = await getCurrentStore();
  if (!store) return null;

  // Ensure store has a referral code (backfill for legacy stores)
  let code = store.referralCode;
  if (!code) {
    code = await ensureReferralCode(store.id);
    if (!code) return null;
  }

  // Fetch all stores referred by this store
  const referredStores = await db.query.stores.findMany({
    where: eq(stores.referredByStoreId, store.id),
    columns: {
      id: true,
      name: true,
      slug: true,
      logoUrl: true,
      createdAt: true,
    },
    orderBy: (stores, { desc }) => [desc(stores.createdAt)],
  });

  // The Referrer Reward ledger for this store, plus the store's own billing (used to
  // value the free reservations and show how many remain).
  const [rewards, billing] = await Promise.all([
    db.query.referralRewards.findMany({
      where: and(
        eq(referralRewards.referrerStoreId, store.id),
        eq(referralRewards.status, 'granted'),
      ),
      columns: {
        referredStoreId: true,
        freeReservations: true,
        creditCents: true,
      },
    }),
    getStoreBilling(store.id),
  ]);

  const rewardedIds = new Set(rewards.map((r) => r.referredStoreId));
  const unitValueCents = priceForLocationIndex(billing.config, 1);
  const freeReservationsEarned = rewards.reduce(
    (sum, r) => sum + r.freeReservations,
    0,
  );
  const creditEarnedCents = rewards.reduce((sum, r) => sum + r.creditCents, 0);
  const rewardValueCents =
    freeReservationsEarned * unitValueCents + creditEarnedCents;

  // Fetch all referred stores' subscriptions in one query (avoid an N+1 fan-out).
  const referredIds = referredStores.map((ref) => ref.id);
  const subs = referredIds.length
    ? await db.query.subscriptions.findMany({
        where: inArray(subscriptions.storeId, referredIds),
        columns: { storeId: true, planSlug: true, status: true },
      })
    : [];
  const subByStore = new Map(subs.map((s) => [s.storeId, s]));

  const referrals: ReferralData[] = referredStores.map((ref) => {
    const sub = subByStore.get(ref.id);
    return {
      id: ref.id,
      name: ref.name,
      slug: ref.slug,
      logoUrl: ref.logoUrl,
      joinedAt: ref.createdAt,
      planSlug: sub?.planSlug ?? 'pay_as_you_go',
      subscriptionStatus: sub?.status ?? 'active',
      rewarded: rewardedIds.has(ref.id),
    };
  });

  const now = new Date();
  const stats: ReferralStats = {
    total: referrals.length,
    qualified: rewards.length,
    thisMonth: referrals.filter(
      (r) =>
        r.joinedAt.getUTCMonth() === now.getUTCMonth() &&
        r.joinedAt.getUTCFullYear() === now.getUTCFullYear(),
    ).length,
    freeReservationsEarned,
    rewardValueCents,
    freeReservationsRemaining: billing.freeReservationsRemaining,
    freeReservationsRemainingValueCents:
      billing.freeReservationsRemaining * unitValueCents,
    currency: billing.config.currency,
  };

  const programConfig = getReferralProgramConfig();
  const program: ReferralProgramSummary = {
    referrerReward: programConfig.referrerRewardFreeReservations,
    referredReward: programConfig.referredRewardFreeReservations,
    // Value the headline reward from the same entry-tier tariff used for the stats euro
    // anchor, so "N réservations offertes (≈ Y €)" stays consistent across the hub.
    rewardValueCents:
      programConfig.referrerRewardFreeReservations * unitValueCents,
    referrerRewardKind:
      billing.billingMode === 'subscription'
        ? 'invoice_credit'
        : 'free_reservations',
    minQualifyingAmountCents: programConfig.minQualifyingAmountCents,
    currency: billing.config.currency,
  };

  const referralUrl = buildReferralUrl(code);

  return {
    storeId: store.id,
    referrals,
    stats,
    program,
    referralUrl,
    referralCode: code,
  };
}

/**
 * Lightweight Referrer Reward summary for the current store: the headline free-reservation
 * count and its indicative euro value at the store's entry-tier tariff. Powers the
 * self-contained referral nudge (which fetches its own data over oRPC rather than threading
 * props through the deeply-nested payment UI). Cheaper than {@link getReferralData} — it
 * skips the referrals list and the reward ledger. Null for a store the billing service
 * bills: the reward is a credit on Louez's own billing, which it never gets
 * (maybeGrantReferrerReward).
 */
export async function getReferralRewardSummary(): Promise<{
  referrerReward: number;
  rewardValueCents: number;
  currency: string;
  /** The store's current free-reservation balance and the total ever granted (for a gauge). */
  freeReservationsRemaining: number;
  freeReservationsGranted: number;
  rewardKind: ReferralRewardKind;
} | null> {
  const store = await getCurrentStore();
  if (!store) return null;
  if (!(await legacyBillingApplies(store.id, new Date()))) return null;

  const billing = await getStoreBilling(store.id);
  const unitValueCents = priceForLocationIndex(billing.config, 1);
  const programConfig = getReferralProgramConfig();

  return {
    referrerReward: programConfig.referrerRewardFreeReservations,
    rewardValueCents:
      programConfig.referrerRewardFreeReservations * unitValueCents,
    currency: billing.config.currency,
    freeReservationsRemaining: billing.freeReservationsRemaining,
    freeReservationsGranted: billing.freeReservationsGranted,
    rewardKind:
      billing.billingMode === 'subscription'
        ? 'invoice_credit'
        : 'free_reservations',
  };
}

/**
 * Generate and persist a referral code for legacy stores that don't have one.
 */
async function ensureReferralCode(storeId: string): Promise<string | null> {
  let code = generateReferralCode();

  for (let attempt = 0; attempt < 10; attempt++) {
    const exists = await db.query.stores.findFirst({
      where: eq(stores.referralCode, code),
    });
    if (!exists) break;
    code = generateReferralCode();
  }

  await db
    .update(stores)
    .set({ referralCode: code, updatedAt: new Date() })
    .where(eq(stores.id, storeId));

  return code;
}

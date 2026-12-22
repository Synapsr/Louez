import { and, asc, eq, inArray, lte } from "drizzle-orm";

import {
  db,
  markStore,
  markSubscriptionRow,
  storeExtraFeatures,
  storePlanTerms,
  stores,
  subscriptions,
  type Transaction,
} from "@louez/db";
import { env } from "@/env";
import { isBillingEnabled } from "@/lib/billing/mode";
import { getPayAsYouGoPlan, getPlan } from "@/lib/plans";
import { ensurePlanRow } from "@/lib/pay-as-you-go/pricing-lock";
import { log } from "@/lib/evlog";
import {
  type FeatureUpdate,
  type PlanUpdate,
  type PlanRecord,
  accessExpired,
  featureInventory,
  planPrices,
  termEnd,
  termsSchema,
} from "./plan-terms";

export type PlanReport = {
  features?: NonNullable<ReturnType<typeof featureInventory>>;
  planOffers?: { prices: ReturnType<typeof planPrices> };
};

const readable = () => isBillingEnabled() && env.BILLING_PLAN_OFFERS === "true";
const featuresEnabled = () => isBillingEnabled() && env.BILLING_EXTRA_FEATURES === "true";

export async function planReport(): Promise<PlanReport> {
  const report: PlanReport = {};
  if (featuresEnabled()) {
    try {
      const pro = getPlan("pro");
      const ultra = getPlan("ultra");
      const rows = await db
        .select({ storeId: storeExtraFeatures.storeId, feature: storeExtraFeatures.feature })
        .from(storeExtraFeatures)
        .limit(15_001);
      const features =
        pro && ultra && featureInventory({ pay_as_you_go: getPayAsYouGoPlan(), pro, ultra }, rows);
      if (features) report.features = features;
      else log.error("billing", "incomplete feature inventory omitted");
    } catch {
      log.error("billing", "feature inventory unavailable");
    }
  }
  if (readable()) {
    try {
      const { publishedPlanCatalog } = await import("@/lib/billing/plan-pricing");
      // Do not hold up policies and acknowledgements during a Stripe outage.
      const catalogue = await Promise.race([
        publishedPlanCatalog(),
        new Promise<never>((_, reject) => {
          setTimeout(() => reject(new Error("plan catalogue timed out")), 2_000).unref();
        }),
      ]);
      const prices = [...catalogue.values()].flatMap(({ pricing }) => planPrices(pricing));
      report.planOffers = { prices: prices.length > 512 ? [] : prices };
    } catch {
      log.error("billing", "subscription catalogue unavailable");
      report.planOffers = { prices: [] };
    }
  }
  return report;
}

async function lockStore(tx: Transaction, storeId: string) {
  const [store] = await tx
    .select({ id: stores.id })
    .from(stores)
    .where(eq(stores.id, storeId))
    .for("update");
  // MySQL's default collation is case insensitive, the contract's ids are not.
  return store?.id === storeId;
}

async function applyFeatures(update: FeatureUpdate, reported: FeatureUpdate["extraFeatures"]) {
  const { storeId, extraFeatures } = update;
  await db.transaction(async (tx) => {
    if (!(await lockStore(tx, storeId))) return;
    const rows = await tx
      .select({ feature: storeExtraFeatures.feature })
      .from(storeExtraFeatures)
      .where(eq(storeExtraFeatures.storeId, storeId))
      .for("update");
    const current = new Set(rows.map((r) => r.feature));
    if (current.size !== reported.length || reported.some((key) => !current.has(key))) return;
    const removed = reported.filter((key) => !extraFeatures.includes(key));
    const added = extraFeatures.filter((key) => !current.has(key));
    if (removed.length)
      await tx
        .delete(storeExtraFeatures)
        .where(
          and(
            eq(storeExtraFeatures.storeId, storeId),
            inArray(storeExtraFeatures.feature, removed),
          ),
        );
    if (added.length)
      await tx.insert(storeExtraFeatures).values(added.map((feature) => ({ storeId, feature })));
  });
}

async function lockPlan(tx: Transaction, storeId: string) {
  const [subscription] = await tx
    .select({
      billingMode: subscriptions.billingMode,
      planSlug: subscriptions.planSlug,
      status: subscriptions.status,
      stripeSubscriptionId: subscriptions.stripeSubscriptionId,
    })
    .from(subscriptions)
    .where(eq(subscriptions.storeId, storeId))
    .for("update");
  const [current] = await tx
    .select()
    .from(storePlanTerms)
    .where(eq(storePlanTerms.storeId, storeId))
    .for("update");
  return { subscription, current };
}

function holdsDirectPlan({ current, subscription }: Awaited<ReturnType<typeof lockPlan>>) {
  if (
    !subscription ||
    subscription.stripeSubscriptionId ||
    subscription.billingMode !== "subscription" ||
    current?.state !== "active"
  )
    return false;
  const terms = termsSchema.safeParse(current.terms).data;
  return terms?.percentOff === 100 && terms.slug === subscription.planSlug;
}

/** Never touch the frozen Usage pricing, customer, credits or a paid subscription. */
async function restoreUsage(tx: Transaction, storeId: string, at: Date) {
  await tx
    .update(subscriptions)
    .set({
      billingMode: "pay_as_you_go",
      planSlug: "pay_as_you_go",
      status: "active",
      updatedAt: at,
    })
    .where(eq(subscriptions.storeId, storeId));
}

async function sendPlanSoon(storeId: string) {
  // Imported here because this fast path itself runs a heartbeat. The regular relay
  // is the fallback outside a request, or when scheduling fails.
  const { syncPlanSoon } = await import("./plan-sync-soon");
  syncPlanSoon(storeId);
}

async function applyPlan({ storeId, version, terms }: PlanUpdate, now: Date) {
  const changed = await db.transaction(async (tx) => {
    if (!(await lockStore(tx, storeId))) return;
    const plan = await lockPlan(tx, storeId);
    const { subscription, current } = plan;
    if ((current?.version ?? 0) >= version || current?.state === "checkout") return;
    const direct = holdsDirectPlan(plan);
    const incompatible =
      subscription &&
      !direct &&
      (Boolean(subscription.stripeSubscriptionId) ||
        (subscription.billingMode === "subscription" && subscription.status !== "cancelled"));
    let state: PlanRecord["state"];
    if (incompatible) state = "blocked";
    else if (!terms) state = "ended";
    else if (terms.percentOff === 100) state = "active";
    else state = "available";
    if (state === "active" && terms) {
      await ensurePlanRow(tx, storeId, now);
      await tx
        .update(subscriptions)
        .set({
          billingMode: "subscription",
          planSlug: terms.slug,
          status: "active",
          updatedAt: now,
        })
        .where(eq(subscriptions.storeId, storeId));
    } else if (direct) await restoreUsage(tx, storeId, now);
    const values = {
      version,
      terms,
      state,
      checkoutUntil: null,
      checkoutId: null,
      startedAt: state === "active" ? now : null,
      endsAt: state === "active" && terms ? termEnd(now, terms.months) : null,
    };
    await tx
      .insert(storePlanTerms)
      .values({ storeId, ...values })
      .onDuplicateKeyUpdate({ set: values });
    if (state === "active" || direct) await markSubscriptionRow(tx, storeId);
    else await markStore(tx, storeId);
    return state === "active" || direct;
  });
  if (changed) await sendPlanSoon(storeId);
}

type DuePlan = Pick<PlanRecord, "storeId" | "version" | "checkoutId">;

async function expireOne({ storeId, version, checkoutId }: DuePlan, at: Date) {
  try {
    if (checkoutId) {
      // Expiry by the local clock alone is not proof of abandonment. A completed
      // payment may still be waiting for its webhook.
      const { stripe } = await import("@/lib/stripe/client");
      const session = await stripe.checkout.sessions
        .retrieve(
          checkoutId,
          {},
          {
            timeout: 1_500,
            maxNetworkRetries: 0,
          },
        )
        .catch(() => null);
      if (session?.status !== "expired") {
        // Keep checking, without letting the oldest sessions starve later ones.
        await db
          .update(storePlanTerms)
          .set({ checkoutUntil: new Date(at.getTime() + 60_000) })
          .where(
            and(
              eq(storePlanTerms.storeId, storeId),
              eq(storePlanTerms.version, version),
              eq(storePlanTerms.state, "checkout"),
              eq(storePlanTerms.checkoutId, checkoutId),
              lte(storePlanTerms.checkoutUntil, at),
            ),
          );
        if (!session) log.error("billing", "plan checkout expiry will be retried");
        return;
      }
    }
    const restored = await db.transaction(async (tx) => {
      if (!(await lockStore(tx, storeId))) return;
      const plan = await lockPlan(tx, storeId);
      const row = plan.current;
      if (!row || row.version !== version || row.checkoutId !== checkoutId) return;
      const expired = accessExpired(row, at);
      if (!expired && !(row.state === "checkout" && row.checkoutUntil && row.checkoutUntil <= at))
        return;
      const restore = expired && holdsDirectPlan(plan);
      if (restore) await restoreUsage(tx, storeId, at);
      await tx
        .update(storePlanTerms)
        .set({
          state: expired ? "ended" : "available",
          checkoutUntil: null,
          checkoutId: null,
        })
        .where(eq(storePlanTerms.storeId, storeId));
      if (restore) await markSubscriptionRow(tx, storeId);
      else await markStore(tx, storeId);
      return restore;
    });
    if (restored) await sendPlanSoon(storeId);
  } catch {
    log.error("billing", "plan expiry will be retried");
  }
}

/** Run locally even when the service is unreachable. The access read also checks the date. */
export async function expirePlanTerms(at = new Date()) {
  if (!isBillingEnabled()) return;
  const fields = {
    storeId: storePlanTerms.storeId,
    version: storePlanTerms.version,
    checkoutId: storePlanTerms.checkoutId,
  };
  const due = await db
    .select(fields)
    .from(storePlanTerms)
    .where(and(eq(storePlanTerms.state, "active"), lte(storePlanTerms.endsAt, at)))
    .orderBy(asc(storePlanTerms.endsAt))
    .limit(100);
  for (const row of due) await expireOne(row, at);
  // A slow payment provider must not block local access expiry or the main sync.
  const checkouts = await db
    .select(fields)
    .from(storePlanTerms)
    .where(and(eq(storePlanTerms.state, "checkout"), lte(storePlanTerms.checkoutUntil, at)))
    .orderBy(asc(storePlanTerms.checkoutUntil))
    .limit(5);
  await Promise.all(checkouts.map((row) => expireOne(row, at)));
}

export async function applyPlanReport(
  request: PlanReport,
  response: { featureUpdates?: FeatureUpdate[]; planOfferUpdates?: PlanUpdate[] },
  at = new Date(),
) {
  if (request.features && featuresEnabled()) {
    const reported = new Map(
      request.features.stores.map((row) => [row.storeId, row.extraFeatures]),
    );
    for (const update of response.featureUpdates ?? []) {
      try {
        await applyFeatures(update, reported.get(update.storeId) ?? []);
      } catch {
        log.error("billing", "feature update will be retried");
      }
    }
  }
  if (request.planOffers && readable()) {
    for (const update of response.planOfferUpdates ?? []) {
      try {
        await applyPlan(update, at);
      } catch {
        log.error("billing", "plan update will be retried");
      }
    }
  }
}

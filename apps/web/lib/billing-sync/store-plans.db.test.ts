import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";

import { eq } from "drizzle-orm";
import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";
import {
  startFakeBillingService,
  useFakeServiceEnv,
  captureAlerts,
  type FakeBillingService,
} from "./fake-billing-service.fixtures";
import { type PlanUpdate, planOfferUpdates, termEnd, featureUpdates } from "./plan-terms";

const direct: PlanUpdate = {
  storeId: "SampleA",
  version: 1,
  terms: { slug: "pro", interval: "monthly", percentOff: 100, months: 1, quote: null },
};
const paid: PlanUpdate = {
  ...direct,
  version: 2,
  terms: {
    slug: "ultra",
    interval: "monthly",
    percentOff: 20,
    months: 3,
    quote: { currency: "EUR", amountMinor: 1000 },
  },
};

test("a calendar month clips in UTC and a repeated target or invalid duration is rejected", () => {
  assert.equal(
    termEnd(new Date("2028-01-31T12:15:00Z"), 1)?.toISOString(),
    "2028-02-29T12:15:00.000Z",
  );
  assert.equal(termEnd(new Date(), null), null);
  for (const invalid of [
    [direct, direct],
    [{ ...paid, terms: { ...paid.terms, interval: "yearly" } }],
    [{ ...direct, terms: { ...direct.terms, percentOff: 99 } }],
    [{ ...paid, terms: { ...paid.terms, percentOff: 100 } }],
  ]) {
    assert.equal(planOfferUpdates.safeParse(invalid).success, false);
  }
  assert.equal(
    featureUpdates.safeParse([
      { storeId: "SampleA", extraFeatures: ["customDomain", "customDomain"] },
    ]).success,
    false,
  );
});

describe("store access through the signed heartbeat", { skip: skipWithoutTestDatabase() }, () => {
  let database: TestDatabase;
  let service: FakeBillingService;
  let restore: () => void;
  let repo: typeof import("@louez/db");
  let plans: typeof import("./store-plans");
  let limits: typeof import("../plan-limits");
  const report = { planOffers: { prices: [] } };
  const apply = (update: PlanUpdate, at?: Date) =>
    plans.applyPlanReport(report, { planOfferUpdates: [update] }, at);
  const read = (id: string) =>
    repo.db.query.storePlanTerms.findFirst({ where: eq(repo.storePlanTerms.storeId, id) });
  const subscription = (id: string) =>
    repo.db.query.subscriptions.findFirst({ where: eq(repo.subscriptions.storeId, id) });
  before(async () => {
    database = await createTestDatabase("store_terms");
    service = await startFakeBillingService();
    restore = useFakeServiceEnv({
      ...service,
      env: { ...service.env, BILLING_PLAN_OFFERS: "true", BILLING_EXTRA_FEATURES: "true" },
    });
    repo = await import("@louez/db");
    plans = await import("./store-plans");
    limits = await import("../plan-limits");
    await repo.db.insert(repo.stores).values(
      ["SampleA", "SampleB", "Direct", "Paid", "Gift", "Merchant", "Expiry", "Later"].map((id) => ({
        id,
        slug: id.toLowerCase(),
        name: id,
        userId: "fixture",
        createdAt: new Date("2026-03-01T00:00:00Z"),
      })),
    );
    await repo.db.insert(repo.subscriptions).values([
      {
        storeId: "Direct",
        billingMode: "pay_as_you_go",
        freeReservationsGranted: 11,
        payAsYouGoConfig: { flatRateCents: 75 },
        stripeCustomerId: "cus_zero",
      },
      {
        storeId: "Paid",
        billingMode: "subscription",
        planSlug: "ultra",
        stripeSubscriptionId: "sub_paid",
        status: "active",
      },
    ]);
  });
  after(async () => {
    await repo?.db.$client.end();
    await service?.close();
    restore?.();
    await database?.drop();
  });
  test("requires a signed, valid response and opt-in, keeps existing extras and acknowledges direct access independently of payment", async () => {
    const { db, storeExtraFeatures } = repo;
    await db
      .insert(storeExtraFeatures)
      .values({ storeId: "SampleA", feature: "reviewBoosterAutomation" });
    const { runHeartbeat } = await import("./heartbeat");
    let signed = false;
    const response = {
      serverTime: new Date().toISOString(),
      policiesEtag: "p-terms-12345",
      resync: [],
      resyncStores: [],
      manifestsWanted: [],
      planOfferUpdates: [direct],
      featureUpdates: [
        { storeId: "SampleA", extraFeatures: ["reviewBoosterAutomation", "multiStoreDashboard"] },
      ],
    };
    service.handle("/heartbeat", () => ({ status: 200, body: response, signed }));
    service.handle("/policies", () => ({
      status: 200,
      body: {
        schema: "louez.billing.policy-set/1",
        etag: response.policiesEtag,
        generatedAt: new Date().toISOString(),
        history: true,
        policies: [],
      },
    }));
    const { log } = captureAlerts();
    const beat = () => runHeartbeat({ alerts: { log, alert: async () => {} } });
    await plans.applyPlanReport({}, { planOfferUpdates: [direct] });
    assert.equal((await beat()).outcome, "failed");
    assert.equal(await read("SampleA"), undefined);
    signed = true;
    response.planOfferUpdates.push(direct);
    assert.equal((await beat()).outcome, "failed");
    response.planOfferUpdates.pop();
    assert.equal((await beat()).outcome, "ok");
    const first = await read("SampleA");
    assert.equal(first?.state, "active");
    assert.equal((await limits.getStorePlan("SampleA")).slug, "pro");
    assert.equal((await limits.getStorePlan("SampleA")).features.multiStoreDashboard, true);
    assert.equal((await limits.getStorePlan("SampleB")).slug, "pay_as_you_go");
    assert.equal((await subscription("SampleA"))?.stripeSubscriptionId, null);
    assert.equal((await beat()).outcome, "ok");
    assert.deepEqual(await read("SampleA"), first);
    const { buildStoreSnapshot } = await import("./snapshots/store-snapshot");
    const result = await buildStoreSnapshot(db, {
      type: "store",
      storeId: "SampleA",
      aggregateId: "SampleA",
    });
    assert.equal(result.kind, "snapshot");
    if (result.kind === "snapshot") {
      assert.equal(result.data.plan, null);
      assert.equal(result.data.featurePlan, "pro");
      assert.equal(result.data.planOffer?.version, 1);
      assert.equal(result.data.planOffer?.state, "active");
    }
    const before = await plans.planReport();
    await db.insert(storeExtraFeatures).values({ storeId: "SampleA", feature: "customDomain" });
    await plans.applyPlanReport(before, {
      featureUpdates: [{ storeId: "SampleA", extraFeatures: [] }],
    });
    assert.equal((await db.select().from(storeExtraFeatures)).length, 3);
    await plans.applyPlanReport(await plans.planReport(), {
      featureUpdates: [{ storeId: "SampleA", extraFeatures: [] }],
    });
    assert.equal((await db.select().from(storeExtraFeatures)).length, 0);
    assert.ok(service.requests.every((r) => r.verified));
  });

  test("direct access expires at the exclusive end, restoring the original pricing and credits only once", async () => {
    const now = new Date("2028-01-31T10:00:00Z");
    const update = { ...direct, storeId: "Direct" };
    await apply(update, now);
    const end = new Date("2028-02-29T10:00:00Z");
    assert.equal((await read("Direct"))?.endsAt?.getTime(), end.getTime());
    await plans.expirePlanTerms(new Date(end.getTime() - 1));
    assert.equal((await subscription("Direct"))?.planSlug, "pro");
    await plans.expirePlanTerms(end);
    await apply(update, end);
    const result = await subscription("Direct");
    assert.equal(result?.billingMode, "pay_as_you_go");
    assert.equal(result?.freeReservationsGranted, 11);
    assert.deepEqual(result?.payAsYouGoConfig, { flatRateCents: 75 });
    assert.equal(result?.stripeCustomerId, "cus_zero");
    assert.equal((await read("Direct"))?.state, "ended");
  });

  test("an elapsed term stops granting access during a sync outage, and a newer grant wins over expiry", async () => {
    const storeId = "Expiry";
    const terms = await import("../billing/plan-terms");
    await apply({ ...direct, storeId }, new Date("2020-01-31T12:15:00Z"));
    assert.equal((await read(storeId))?.state, "active");
    assert.equal((await limits.getStorePlan(storeId)).slug, "pay_as_you_go");
    assert.equal(await terms.visiblePlanTerms(storeId), null);
    const stale = await subscription(storeId);
    assert.ok(stale);
    assert.equal((await terms.effectiveSubscription(stale)).billingMode, "pay_as_you_go");
    const replacement = {
      ...direct,
      storeId,
      version: 2,
      terms: {
        slug: "ultra" as const,
        percentOff: 100,
        interval: "monthly" as const,
        quote: null,
        months: null,
      },
    };
    await Promise.all([plans.expirePlanTerms(), apply(replacement)]);
    await plans.expirePlanTerms();
    assert.equal((await limits.getStorePlan(storeId)).slug, "ultra");
    assert.equal((await read(storeId))?.endsAt, null);
    await apply({ storeId, version: 3, terms: null });
    await apply(replacement);
    assert.equal((await limits.getStorePlan(storeId)).slug, "pay_as_you_go");
    assert.equal((await read(storeId))?.version, 3);
  });

  test("a subscription bought during delivery always wins over a later grant or withdrawal", async () => {
    const storeId = "Later";
    await apply({ ...paid, storeId });
    await repo.db.insert(repo.subscriptions).values({
      storeId,
      billingMode: "subscription",
      stripeSubscriptionId: "sub_later",
      planSlug: "ultra",
      status: "active",
    });
    const paidRow = await subscription(storeId);
    for (const command of [
      { ...direct, version: 3, storeId },
      { version: 4, storeId, terms: null },
    ]) {
      await apply(command);
      assert.equal((await read(storeId))?.state, "blocked");
      assert.deepEqual(await subscription(storeId), paidRow);
    }
  });

  test("withdrawal preserves extras, a live plan wins and an old offer never comes back", async () => {
    await apply({ ...direct, storeId: "Paid" });
    assert.equal((await read("Paid"))?.state, "blocked");
    assert.equal((await subscription("Paid"))?.stripeSubscriptionId, "sub_paid");
    await apply({ ...direct, storeId: "sAmpleB" });
    assert.equal(await read("SampleB"), undefined);
    await repo.db
      .insert(repo.storeExtraFeatures)
      .values({ storeId: "Gift", feature: "customDomain" });
    await apply({ ...direct, storeId: "Gift" });
    await apply({ storeId: "Gift", version: 2, terms: null });
    await apply({ ...direct, storeId: "Gift" });
    assert.equal((await limits.getStorePlan("Gift")).slug, "pay_as_you_go");
    assert.equal((await limits.getStorePlan("Gift")).features.customDomain, true);
  });

  test("a proposal alone changes no plan and Checkout binds its version, interval and currency", async () => {
    const storeId = "Merchant";
    await apply({ ...paid, storeId });
    assert.equal(await subscription(storeId), undefined);
    const terms = await import("../billing/plan-terms");
    const selection = {
      storeId,
      planSlug: "ultra",
      interval: "monthly" as const,
      currency: "eur",
      expectedVersion: 2,
      until: new Date(Date.now() + 1_800_000),
    };
    for (const invalid of [
      { expectedVersion: 1 },
      { planSlug: "pro" },
      { currency: "usd" },
      { interval: "yearly" as const },
    ]) {
      assert.equal(await terms.reservePlanTerms({ ...selection, ...invalid }), "changed");
    }
    const claims = await Promise.all([0, 1].map(() => terms.reservePlanTerms(selection)));
    assert.equal(claims.filter((result) => result === "changed").length, 1);
    await apply({ storeId, version: 3, terms: null });
    assert.equal((await read(storeId))?.state, "checkout");
    await plans.expirePlanTerms(selection.until);
    assert.equal((await read(storeId))?.state, "available");
    await apply({ storeId, version: 3, terms: null });
    assert.equal(await terms.reservePlanTerms(selection), "changed");
    assert.equal(await subscription(storeId), undefined);
  });
});

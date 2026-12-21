import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, test } from "node:test";
import { eq } from "drizzle-orm";

import {
  createTestDatabase,
  raceOnLockedRow,
  skipWithoutTestDatabase,
  type TestDatabase,
} from "@louez/db/testing";
import {
  captureAlerts,
  startFakeBillingService,
  useFakeServiceEnv,
  type FakeBillingService,
} from "./fake-billing-service.fixtures";

const gift = (storeId: string, sms: number, ai: number, version = 1) => ({
  id: randomUUID(),
  version,
  storeId,
  sms,
  ai,
});

describe("one-time prepaid credits", { skip: skipWithoutTestDatabase() }, () => {
  let database: TestDatabase;
  let service: FakeBillingService;
  let restore: () => void;
  let repo: typeof import("@louez/db");
  let grants: typeof import("./credit-grants");
  const { log, errors } = captureAlerts();
  const apply = (...items: ReturnType<typeof gift>[]) => grants.applyCreditGrants(items, log);
  const balances = async (storeId: string) => {
    const { buildStoreSnapshot } = await import("./snapshots/store-snapshot");
    const result = await buildStoreSnapshot(repo.db, {
      storeId,
      aggregateId: storeId,
      type: "store",
    });
    assert.equal(result.kind, "snapshot");
    return result.data.credits;
  };
  const queued = async (storeId: string) => {
    const row = await repo.db.query.billingSyncQueue.findFirst({
      where: eq(repo.billingSyncQueue.storeId, storeId),
    });
    return row?.version ?? 0;
  };

  before(async () => {
    database = await createTestDatabase("credit_grants");
    service = await startFakeBillingService();
    restore = useFakeServiceEnv({
      ...service,
      env: { ...service.env, BILLING_CREDIT_GRANTS: "true" },
    });
    repo = await import("@louez/db");
    grants = await import("./credit-grants");
    await repo.db.insert(repo.stores).values(
      ["Gift", "Race", "Unpaid", "Demo", "Other", "Overflow", "Retry", "New", "Usage"].map(
        (id) => ({
          id,
          name: id,
          slug: id.toLowerCase(),
          userId: "fixture",
          demoVertical: id === "Demo" ? "example" : null,
        }),
      ),
    );
  });
  after(async () => {
    await repo?.db.$client.end();
    await service?.close();
    restore?.();
    await database?.drop();
  });

  test("requires signed opt-in and rejects malformed, repeated or empty additions before writing", async () => {
    const { runHeartbeat } = await import("./heartbeat");
    const instruction = gift("Gift", 5, 2);
    for (const invalid of [
      [instruction, instruction],
      [instruction, gift("Gift", 1, 0)],
      [instruction, { ...instruction, storeId: "New" }],
      [gift("Gift", 0, 0)],
      [gift("Gift", -1, 1)],
      [gift("Gift", 1, 0.1)],
      [gift("Gift", 0, 2_147_483_648)],
      [{ ...instruction, id: "invalid" }],
      [gift("Gift", 1, 1, 0)],
    ])
      assert.equal(grants.creditGrants.safeParse(invalid).success, false);
    const body = {
      serverTime: new Date().toISOString(),
      policiesEtag: "credits-test",
      resync: [],
      resyncStores: [],
      manifestsWanted: [],
      creditGrants: [instruction],
    };
    let signed = true;
    let optedIn = false;
    service.handle("/heartbeat", (request) => {
      assert.equal(request.verified, true);
      optedIn = Object.hasOwn(Object(request.json()), "acceptsCreditGrants");
      return { status: 200, body, signed };
    });
    service.handle("/policies", () => ({
      status: 200,
      body: {
        schema: "louez.billing.policy-set/1",
        etag: body.policiesEtag,
        generatedAt: body.serverTime,
        history: true,
        policies: [],
      },
    }));
    const beat = () => runHeartbeat({ alerts: { log, alert: async () => {} } });
    process.env.BILLING_CREDIT_GRANTS = "false";
    try {
      assert.equal((await beat()).outcome, "ok");
      assert.equal(optedIn, false);
      assert.equal(await balances("Gift"), undefined);
      assert.equal(await queued("Gift"), 0);
    } finally {
      process.env.BILLING_CREDIT_GRANTS = "true";
    }
    signed = false;
    assert.equal((await beat()).outcome, "failed");
    signed = true;
    body.creditGrants.push(instruction);
    assert.equal((await beat()).outcome, "failed");
    body.creditGrants.pop();
    assert.deepEqual(await balances("Gift"), {
      smsBalance: 0,
      smsCommitted: 0,
      aiMicro: 0,
      lastGrant: null,
    });
    assert.equal((await beat()).outcome, "ok");
    assert.equal(optedIn, true);
    assert.equal((await beat()).outcome, "ok");
    assert.equal(await queued("Gift"), 1);
    assert.deepEqual(await balances("Gift"), {
      smsBalance: 5,
      smsCommitted: 0,
      aiMicro: 2_000_000,
      lastGrant: { id: instruction.id, version: 1 },
    });
    assert.equal((await repo.db.select().from(repo.smsTopupTransactions)).length, 0);
    const [addition] = await repo.db.select().from(repo.aiCreditTransactions);
    assert.equal(addition.type, "grant");
    assert.equal(addition.amountCents, 0);
    assert.equal(addition.stripeSessionId, null);
    assert.equal((await repo.db.select().from(repo.subscriptions)).length, 0);
  });

  test("concurrent delivery, missing predecessors, replay after spending, store isolation and deletion", async () => {
    const first = gift("Race", 3, 0);
    const second = gift("Race", 0, 4, 2);
    await apply(second, gift("race", 1, 1), gift("Demo", 1, 1), gift("Missing", 1, 1));
    assert.equal(await queued("Race"), 0);
    assert.equal((await balances("Demo"))?.lastGrant, null);
    await raceOnLockedRow(database, { table: "stores", id: "Race" }, [
      () => apply(first),
      () => apply(first),
    ]);
    assert.equal((await balances("Race"))?.smsBalance, 3);
    assert.equal(await queued("Race"), 1);
    const { recordSmsAcceptance, takePrepaidSmsCredit } = await import("../sms/delivery-record");
    await recordSmsAcceptance({
      id: "msg",
      storeId: "Race",
      reservationId: null,
      customerId: null,
      to: "fixture",
      message: "test",
      templateType: "test",
      messageId: null,
      creditSource: "topup",
    });
    assert.equal((await balances("Race"))?.smsCommitted, 1);
    assert.equal(await queued("Race"), 2);
    await takePrepaidSmsCredit("msg", "Race");
    assert.equal(await queued("Race"), 3);
    await apply(first, second, first, gift("Race", 1, 0, 2));
    assert.deepEqual(await balances("Race"), {
      smsBalance: 2,
      smsCommitted: 0,
      aiMicro: 4_000_000,
      lastGrant: { id: second.id, version: 2 },
    });
    await apply({ ...first, storeId: "Other" });
    assert.equal((await balances("Other"))?.lastGrant, null);
    await repo.db.delete(repo.stores).where(eq(repo.stores.id, "Race"));
    await apply(first);
    assert.equal(
      (
        await repo.db
          .select()
          .from(repo.storeCreditGrants)
          .where(eq(repo.storeCreditGrants.storeId, "Race"))
      ).length,
      0,
    );
  });

  test("settles earlier SMS, preserves auto top-up and purchased totals, and offsets a fractional debit", async () => {
    const { db, smsCredits, smsLogs, aiCredits } = repo;
    const storeId = "Unpaid";
    await db.insert(smsCredits).values({ storeId, balance: 1, totalPurchased: 8, totalUsed: 7 });
    await db.insert(aiCredits).values({
      storeId,
      balanceMicro: -250_000,
      totalPurchasedMicro: 9_000_000,
      autoTopupEnabled: true,
    });
    for (const [i, creditSource] of ["topup_unpaid", "topup_pending", "topup_unpaid"].entries())
      await db
        .insert(smsLogs)
        .values({
          id: "sent" + i,
          storeId,
          creditSource,
          to: "fixture",
          message: "test",
          templateType: "test",
          status: "sent",
        });
    const grant = gift(storeId, 11, 2);
    await apply(grant);
    assert.deepEqual(await balances(storeId), {
      smsBalance: 10,
      smsCommitted: 1,
      aiMicro: 1_750_000,
      lastGrant: { id: grant.id, version: 1 },
    });
    const { getSmsPrepaidBalance } = await import("../plan-limits");
    assert.equal(await getSmsPrepaidBalance(storeId), 9);
    const [sms] = await db.select().from(smsCredits).where(eq(smsCredits.storeId, storeId));
    const [ai] = await db.select().from(aiCredits).where(eq(aiCredits.storeId, storeId));
    assert.equal(sms.totalPurchased, 8);
    assert.equal(sms.totalUsed, 9);
    assert.equal(ai.totalGrantedMicro, 2_000_000);
    assert.equal(ai.totalPurchasedMicro, 9_000_000);
    assert.equal(ai.autoTopupEnabled, true);
  });

  test("a later purchase and prepaid debit are relayed without reapplying a gift or sending monthly usage", async () => {
    const { creditSmsTopup } = await import("../sms/topup-credits");
    const { creditAiCredits } = await import("../ai/advisor/credits");
    const { recordImageEnhanceDebit } = await import("../ai/image/credits");
    const { getPlans } = await import("../plans");
    const storeId = "Usage";
    const first = gift(storeId, 5, 3);
    await apply(first);
    assert.equal(await queued(storeId), 1);
    const transactionId = "sms-topup";
    await repo.db.insert(repo.smsTopupTransactions).values({
      id: transactionId,
      storeId,
      quantity: 2,
      unitPriceCents: 1,
      totalAmountCents: 2,
      currency: "eur",
      status: "pending",
    });
    const payment = {
      transactionId,
      storeId,
      checkoutSessionId: "cs_test",
      paymentIntentId: "pi_test",
      paymentStatus: "paid",
      amountTotal: 2,
      currency: "eur",
    };
    assert.equal((await creditSmsTopup(payment)).credited, 2);
    assert.equal((await creditSmsTopup(payment)).credited, 0);
    assert.equal(await queued(storeId), 2);
    const topup = () =>
      creditAiCredits({ storeId, credits: 2, type: "topup", dedupKey: "ai-topup" });
    assert.equal(await topup(), true);
    assert.equal(await topup(), false);
    assert.equal(await queued(storeId), 3);
    const [base] = getPlans();
    assert.ok(base);
    const debit = (key: string) =>
      recordImageEnhanceDebit(storeId, {
        plan: { ...base, features: { ...base.features, aiCreditsPerMonth: 1 } },
        imageKey: key,
        dedupKey: key,
        billMicro: 750_000,
        costMicroUsd: 0,
      });
    assert.equal(await debit("monthly"), 750_000);
    assert.equal(await queued(storeId), 3);
    assert.equal(await debit("split"), 750_000);
    assert.equal(await debit("split"), 0);
    assert.equal(await queued(storeId), 4);
    await apply(first);
    assert.deepEqual(await balances(storeId), {
      smsBalance: 7,
      smsCommitted: 0,
      aiMicro: 4_500_000,
      lastGrant: { id: first.id, version: 1 },
    });
    assert.equal(await queued(storeId), 4);
  });

  test("a failed second addition rolls back the first and its receipt, then retries independently", async () => {
    const { db, aiCredits, smsCredits } = repo;
    const storeId = "Retry";
    await db.insert(aiCredits).values({ storeId, balanceMicro: Number.MAX_SAFE_INTEGER });
    await db.insert(smsCredits).values({ storeId: "Overflow", balance: 2_147_483_647 });
    const combined = gift(storeId, 9, 1);
    const prior = errors.length;
    await apply(combined, gift("Overflow", 1, 1), gift("New", 1, 0));
    assert.equal(errors.length - prior, 2);
    assert.equal((await balances(storeId))?.smsBalance, 0);
    assert.equal((await balances(storeId))?.lastGrant, null);
    assert.equal(await queued(storeId), 0);
    assert.equal((await balances("Overflow"))?.aiMicro, 0);
    assert.equal((await balances("New"))?.smsBalance, 1);
    await db.update(aiCredits).set({ balanceMicro: 0 }).where(eq(aiCredits.storeId, storeId));
    await apply(combined);
    assert.equal((await balances(storeId))?.smsBalance, 9);
    assert.equal((await balances(storeId))?.aiMicro, 1_000_000);
  });
});

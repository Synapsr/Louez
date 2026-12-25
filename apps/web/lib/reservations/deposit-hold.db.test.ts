import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { after, before, describe, mock, test } from "node:test";

import { and, eq, sql } from "drizzle-orm";
import Stripe from "stripe";

import type { ApiEffectSenders } from "@louez/api/platform/effects";
import {
  createTestDatabase,
  raceOnLockedRow,
  raceOnOpenTransaction,
  skipWithoutTestDatabase,
  type TestDatabase,
  waitForLockWaits,
} from "@louez/db/testing";

import type { DepositCaptureDeps } from "./deposit-hold";
import {
  ATTEMPT_LOOKUP_MAX_PAGES,
  type DepositHoldStripe,
  depositHoldIdempotencyKey,
} from "./deposit-hold-stripe";
import {
  type FakeDepositStripe,
  type FakeIntent,
  fakeDepositStripe,
} from "./fake-deposit-stripe.fixtures";

// The store's deposit hold on a migrated database, with Stripe faked: whatever the
// interleaving of two requests, a retry, the customer's own authorization, a capture
// and a release, one authorization exists per attempt, the reservation references one
// hold, and what the rows say is what the fake Stripe holds. The Connect webhook's
// side is in app/api/webhooks/stripe/connect/deposit-events.db.test.ts, and a random
// walk over every event a hold can see in deposit-hold.model.db.test.ts.

const STORE = "store_deposit_hold";
const ACCOUNT = "acct_deposit_hold";
const NEXT_ACCOUNT = "acct_deposit_next";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

describe("deposit hold (database)", { skip: skipWithoutTestDatabase() }, () => {
  let database: TestDatabase;
  let louezDb: typeof import("@louez/db");
  let hold: typeof import("./deposit-hold");
  let holdWrites: typeof import("./deposit-hold-writes");
  let outbox: typeof import("@louez/api/platform/effects");
  let holdEffects: typeof import("./deposit-hold-effects");
  let authorizationRequest: typeof import("./deposit-authorization-request");
  let depositReturns: typeof import("@louez/api/services/deposit-returns");
  let paymentRecords: typeof import("@louez/api/services/payment-records");
  let counter = 0;
  /** The outbox rows the writes handed to the dispatcher, not run yet. */
  const handedOver: string[] = [];

  before(async () => {
    database = await createTestDatabase("deposit_hold");
    // DATABASE_URL now points at the test database.
    louezDb = await import("@louez/db");
    hold = await import("./deposit-hold");
    holdWrites = await import("./deposit-hold-writes");
    outbox = await import("@louez/api/platform/effects");
    holdEffects = await import("./deposit-hold-effects");
    authorizationRequest = await import("./deposit-authorization-request");
    // Required, as the app's own modules load them: an import here would link
    // packages/api, ES modules, against CommonJS packages whose names it cannot see.
    const load = createRequire(import.meta.url);
    depositReturns = load("@louez/api/services/deposit-returns");
    paymentRecords = load("@louez/api/services/payment-records");
    await louezDb.db.insert(louezDb.stores).values({
      id: STORE,
      userId: "owner",
      name: "Deposit hold",
      slug: "deposit-hold",
      stripeAccountId: ACCOUNT,
    });
  });

  after(async () => {
    await louezDb?.db.$client.end();
    await database?.drop();
  });

  type ReservationOptions = {
    depositStatus?: "pending" | "card_saved" | "failed";
    depositAmount?: string;
    currency?: string | null;
    customerId?: string | null;
    paymentMethodId?: string | null;
  };

  async function createReservation(options: ReservationOptions = {}) {
    const id = `res_${++counter}`;
    const customerId = `cus_${counter}`;
    await louezDb.db.insert(louezDb.customers).values({
      id: customerId,
      storeId: STORE,
      email: `${customerId}@example.test`,
      firstName: "Ada",
      lastName: "Lovelace",
    });
    await louezDb.db.insert(louezDb.reservations).values({
      id,
      storeId: STORE,
      customerId,
      number: `N-${counter}`,
      status: "confirmed",
      startDate: new Date("2026-03-12T09:00:00.000Z"),
      endDate: new Date("2026-03-14T09:00:00.000Z"),
      subtotalAmount: "100.00",
      depositAmount: options.depositAmount ?? "50.00",
      totalAmount: "100.00",
      depositStatus: options.depositStatus ?? "card_saved",
      currency: options.currency ?? null,
      stripeCustomerId: options.customerId === undefined ? "cus_stripe" : options.customerId,
      stripePaymentMethodId:
        options.paymentMethodId === undefined ? "pm_card" : options.paymentMethodId,
      source: "manual",
    });
    return id;
  }

  const setReservation = (
    reservationId: string,
    values: Partial<typeof louezDb.reservations.$inferInsert>,
  ) =>
    louezDb.db
      .update(louezDb.reservations)
      .set(values)
      .where(eq(louezDb.reservations.id, reservationId));

  async function readDeposit(reservationId: string) {
    const r = louezDb.reservations;
    const [row] = await louezDb.db
      .select({
        status: r.depositStatus,
        paymentIntentId: r.depositPaymentIntentId,
        paymentMethodId: r.stripePaymentMethodId,
      })
      .from(r)
      .where(eq(r.id, reservationId));
    return row;
  }

  async function readHolds(reservationId: string) {
    const p = louezDb.payments;
    return louezDb.db
      .select({
        id: p.id,
        status: p.status,
        paymentIntentId: p.stripePaymentIntentId,
        amount: p.amount,
        currency: p.currency,
        grossMinor: p.grossMinor,
        insuranceShareMinor: p.insuranceShareMinor,
        origin: p.origin,
        stripeAccountId: p.stripeAccountId,
        releaseOwedAt: p.releaseOwedAt,
      })
      .from(p)
      .where(and(eq(p.reservationId, reservationId), eq(p.type, "deposit_hold")))
      .orderBy(p.createdAt, p.id);
  }

  /**
   * Each hold row as `[status, PaymentIntent]`, sorted; `release_owed` for an
   * authorization Louez decided against and Stripe has not confirmed released.
   */
  const holdStates = async (reservationId: string) =>
    (await readHolds(reservationId))
      .map((row) => [row.releaseOwedAt ? "release_owed" : row.status, row.paymentIntentId])
      .sort();

  async function readCaptures(reservationId: string) {
    const p = louezDb.payments;
    return louezDb.db
      .select({ paymentIntentId: p.stripePaymentIntentId, amount: p.amount, status: p.status })
      .from(p)
      .where(and(eq(p.reservationId, reservationId), eq(p.type, "deposit_capture")));
  }

  async function readActivity(reservationId: string) {
    const a = louezDb.reservationActivity;
    const rows = await louezDb.db
      .select({ type: a.activityType })
      .from(a)
      .where(eq(a.reservationId, reservationId));
    return rows.map((row) => row.type).sort();
  }

  /** The outbox rows that ask Stripe to release an authorization of the reservation. */
  async function readReleaseEffects(reservationId: string) {
    const e = louezDb.apiEffects;
    return louezDb.db
      .select({ id: e.id, status: e.status, attempts: e.attempts, payload: e.payload })
      .from(e)
      .where(
        and(
          eq(e.type, "deposit.holdRelease"),
          sql`JSON_UNQUOTE(JSON_EXTRACT(${e.payload}, '$.reservationId')) = ${reservationId}`,
        ),
      )
      .orderBy(e.seq);
  }

  /**
   * Makes the reservation's pending attempt that much older: its creation, its claim
   * and its last request to Stripe.
   */
  const ageAttempt = (reservationId: string, ms: number) => {
    const p = louezDb.payments;
    const seconds = sql.raw(String(Math.round(ms / 1000)));
    return louezDb.db
      .update(p)
      .set({
        createdAt: sql`${p.createdAt} - INTERVAL ${seconds} SECOND`,
        updatedAt: sql`${p.updatedAt} - INTERVAL ${seconds} SECOND`,
        claimedUntil: sql`${p.claimedUntil} - INTERVAL ${seconds} SECOND`,
        providerRequestedAt: sql`${p.providerRequestedAt} - INTERVAL ${seconds} SECOND`,
      })
      .where(
        and(
          eq(p.reservationId, reservationId),
          eq(p.type, "deposit_hold"),
          eq(p.status, "pending"),
        ),
      );
  };

  /** Stripe, with the card of `createReservation` saved on its customer. */
  const stripeWithCard = (options?: Parameters<typeof fakeDepositStripe>[0]) => {
    const stripe = fakeDepositStripe(options);
    stripe.saveCard(ACCOUNT, "pm_card", "cus_stripe");
    return stripe;
  };

  const depsOf = (stripe: FakeDepositStripe): DepositCaptureDeps => ({
    database: louezDb.db,
    stripe: stripe.port,
    dispatchEffects: (ids) => {
      handedOver.push(...ids);
    },
    settleLateFeeSessions: async () => "clear",
  });

  /** The app's senders, as far as these tests queue rows: the release of a hold. */
  const sendersOf = (stripe: FakeDepositStripe) =>
    ({
      ...holdEffects.createDepositHoldEffectSenders({
        database: louezDb.db,
        stripe: stripe.port,
      }),
    }) as ApiEffectSenders;

  /** Runs the outbox rows handed over so far, as the app does once it has answered. */
  const runHandedOver = (stripe: FakeDepositStripe) =>
    outbox.dispatchEffects(handedOver.splice(0), sendersOf(stripe));

  /** The cron's pass, once every failed or untaken row of the reservation is due. */
  async function runCron(reservationId: string, stripe: FakeDepositStripe) {
    const e = louezDb.apiEffects;
    const ids = (await readReleaseEffects(reservationId)).map((row) => row.id);
    for (const id of ids) {
      await louezDb.db
        .update(e)
        .set({
          nextAttemptAt: sql`NOW(3) - INTERVAL 1 SECOND`,
          createdAt: sql`NOW(3) - INTERVAL 1 HOUR`,
        })
        .where(eq(e.id, id));
    }
    return outbox.retryDueEffects(sendersOf(stripe));
  }

  const request = (
    reservationId: string,
    stripe: FakeDepositStripe,
    options: { accountId?: string; storeSettings?: { currency: string } | null } = {},
  ) =>
    hold.authorizeDepositHold(
      {
        reservationId,
        storeId: STORE,
        stripeAccountId: options.accountId ?? ACCOUNT,
        storeSettings: options.storeSettings === undefined ? { currency: "EUR" } : null,
        actorUserId: null,
      },
      depsOf(stripe),
    );

  const settlement = (reservationId: string, fallbackAccountId: string | null = ACCOUNT) => ({
    reservationId,
    storeId: STORE,
    fallbackAccountId,
    storeSettings: { currency: "EUR" },
    actorUserId: null,
  });

  /**
   * What the Connect webhook or the customer's confirmation writes for a PaymentIntent
   * as Stripe has it now: its outcome, or why it was written nowhere.
   */
  async function settle(
    reservationId: string,
    stripe: FakeDepositStripe,
    paymentIntentId: string,
    accountId = ACCOUNT,
  ) {
    const settled = await holdWrites.settleDepositIntent(louezDb.db, {
      reservationId,
      accountId,
      intent: stripe.toIntent(stripe.intentOf(accountId, paymentIntentId)),
      actorUserId: null,
    });
    if (settled.status !== "settled") {
      return settled.status === "refused" ? settled.reason : settled.status;
    }
    handedOver.push(...settled.effectIds);
    return settled.outcome;
  }

  /** The customer authorizes the deposit on the storefront, and Louez records it. */
  async function customerAuthorizes(reservationId: string, stripe: FakeDepositStripe) {
    const intent = stripe.customerAuthorizes({ accountId: ACCOUNT, reservationId });
    return { intent, outcome: await settle(reservationId, stripe, intent.id) };
  }

  test("a hold is authorized once and recorded with its facts", async () => {
    const reservationId = await createReservation();
    const stripe = stripeWithCard();

    const result = await request(reservationId, stripe);

    assert.equal(stripe.calls.length, 1);
    const [{ key, request: sent }] = stripe.calls;
    const [row] = await readHolds(reservationId);
    assert.equal(key, depositHoldIdempotencyKey(row.id));
    assert.deepEqual(sent, {
      accountId: ACCOUNT,
      attemptId: row.id,
      customerId: "cus_stripe",
      paymentMethodId: "pm_card",
      amountMinor: 5000,
      currency: "EUR",
      reservationId,
      reservationNumber: `N-${counter}`,
      customerName: "Ada Lovelace",
    });
    const paymentIntentId = stripe.held()[0].id;
    assert.deepEqual(result, { ok: true, paymentIntentId, amount: 50, currency: "EUR" });
    assert.deepEqual(row, {
      id: row.id,
      status: "authorized",
      paymentIntentId,
      amount: "50.00",
      currency: "EUR",
      grossMinor: 5000,
      insuranceShareMinor: 0,
      origin: "deposit",
      stripeAccountId: ACCOUNT,
      releaseOwedAt: null,
    });
    assert.deepEqual(await readDeposit(reservationId), {
      status: "authorized",
      paymentIntentId,
      paymentMethodId: "pm_card",
    });
    assert.deepEqual(await readActivity(reservationId), ["deposit_authorized"]);
  });

  test("the hold is in the reservation's currency, not the store's of today", async () => {
    const stripe = stripeWithCard();
    // Booked in euros; the store has moved to dollars since.
    const frozen = await createReservation({ currency: "EUR", depositAmount: "300.00" });
    // Booked before a reservation had its own currency: the store's.
    const legacy = await createReservation({ currency: null, depositAmount: "300.00" });
    const send = (reservationId: string) =>
      hold.authorizeDepositHold(
        {
          reservationId,
          storeId: STORE,
          stripeAccountId: ACCOUNT,
          storeSettings: { currency: "USD" },
          actorUserId: null,
        },
        depsOf(stripe),
      );

    const results = [await send(frozen), await send(legacy)];

    assert.deepEqual(
      stripe.calls.map((call) => [call.request.currency, call.request.amountMinor]),
      [
        ["EUR", 30_000],
        ["USD", 30_000],
      ],
    );
    assert.deepEqual(
      results.map((result) => result.ok && result.currency),
      ["EUR", "USD"],
    );
    assert.equal((await readHolds(frozen))[0].currency, "EUR");
    assert.equal((await readHolds(legacy))[0].currency, "USD");
  });

  test("two requests at once: one calls Stripe, the other finds the attempt in progress", async () => {
    const reservationId = await createReservation();
    const stripe = stripeWithCard();
    // Stripe answers once one of the two requests is back: the other one.
    let back = () => {};
    const oneBack = new Promise<void>((resolve) => {
      back = resolve;
    });
    stripe.next.push(async (authorization, key) => {
      await Promise.race([oneBack, new Promise((resolve) => setTimeout(resolve, 3_000))]);
      return stripe.accept(authorization, key);
    });
    const send = async () => {
      const result = await request(reservationId, stripe);
      back();
      return result;
    };

    const results = await raceOnLockedRow(database, { table: "reservations", id: reservationId }, [
      send,
      send,
    ]);

    assert.equal(stripe.calls.length, 1);
    assert.equal(stripe.held().length, 1);
    assert.deepEqual(results.map((result) => (result.ok ? "authorized" : result.error)).sort(), [
      "authorized",
      "errors.stripe.authorizationInProgress",
    ]);
    const holds = await readHolds(reservationId);
    assert.equal(holds.length, 1);
    assert.equal(holds[0].status, "authorized");
    assert.equal(holds[0].paymentIntentId, stripe.held()[0].id);
    assert.equal((await readDeposit(reservationId))?.paymentIntentId, stripe.held()[0].id);
  });

  test("an answer lost on its way back is looked up at once: the hold is recorded", async () => {
    const reservationId = await createReservation();
    const stripe = stripeWithCard();
    stripe.next.push(stripe.lostAnswer);

    const result = await request(reservationId, stripe);

    assert.equal(stripe.calls.length, 1);
    assert.equal(stripe.held().length, 1);
    assert.equal(result.ok && result.paymentIntentId, stripe.held()[0].id);
    assert.deepEqual(await holdStates(reservationId), [["authorized", stripe.held()[0].id]]);
    assert.equal((await readDeposit(reservationId))?.paymentIntentId, stripe.held()[0].id);
  });

  test("a request Stripe is still running is kept, then sent again with its key: one hold", async () => {
    const reservationId = await createReservation();
    const stripe = stripeWithCard();
    stripe.next.push(stripe.stillRunning);

    const first = await request(reservationId, stripe);

    assert.deepEqual(first, { ok: false, error: "errors.stripe.authorizationUnconfirmed" });
    // Nothing is decided: the deposit did not fail, and the attempt is kept. Finding
    // no PaymentIntent proved nothing: Stripe had not made it yet.
    assert.equal((await readDeposit(reservationId))?.status, "card_saved");
    assert.deepEqual(await holdStates(reservationId), [["pending", null]]);
    assert.deepEqual(await readActivity(reservationId), []);

    stripe.finishRunning();
    const second = await request(reservationId, stripe);

    assert.equal(stripe.calls.length, 2);
    assert.equal(stripe.calls[1].key, stripe.calls[0].key);
    assert.deepEqual(stripe.calls[1].request, stripe.calls[0].request);
    assert.equal(stripe.held().length, 1);
    assert.equal(second.ok && second.paymentIntentId, stripe.held()[0].id);
    assert.deepEqual(await holdStates(reservationId), [["authorized", stripe.held()[0].id]]);
    assert.equal((await readDeposit(reservationId))?.paymentIntentId, stripe.held()[0].id);
  });

  test("a request that never reached Stripe is sent again with its key", async () => {
    const reservationId = await createReservation();
    const stripe = stripeWithCard();
    stripe.next.push(stripe.neverArrives);

    assert.deepEqual(await request(reservationId, stripe), {
      ok: false,
      error: "errors.stripe.authorizationUnconfirmed",
    });
    const second = await request(reservationId, stripe);

    assert.equal(second.ok, true);
    assert.equal(stripe.calls[1].key, stripe.calls[0].key);
    assert.equal(stripe.held().length, 1);
    assert.equal((await readHolds(reservationId)).length, 1);
  });

  test("an attempt whose request died is refused while it may still run, then taken over", async () => {
    const reservationId = await createReservation();
    const stripe = stripeWithCard();
    // The first request reaches Stripe and its process dies: nothing gives the attempt back.
    let died = () => {};
    const reachedStripe = new Promise<void>((resolve) => {
      died = resolve;
    });
    let answerLate = () => {};
    stripe.next.push(async (authorization, key) => {
      const answer = await stripe.accept(authorization, key);
      died();
      return new Promise((resolve) => {
        answerLate = () => resolve(answer);
      });
    });
    const slow = request(reservationId, stripe);
    await reachedStripe;

    await ageAttempt(reservationId, MINUTE);
    const early = await request(reservationId, stripe);
    assert.deepEqual(early, { ok: false, error: "errors.stripe.authorizationInProgress" });
    assert.equal(stripe.calls.length, 1);

    await ageAttempt(reservationId, hold.DEPOSIT_HOLD_CLAIM_SECONDS * 1000);
    const takeover = await request(reservationId, stripe);
    assert.equal(takeover.ok, true);
    assert.equal(stripe.calls.length, 2);
    assert.equal(stripe.calls[1].key, stripe.calls[0].key);

    // The first request was only slow: it comes back and finds its hold recorded.
    answerLate();
    assert.deepEqual(await slow, takeover);
    assert.equal(stripe.held().length, 1);
    assert.deepEqual(await holdStates(reservationId), [["authorized", stripe.held()[0].id]]);
    assert.deepEqual(await readActivity(reservationId), ["deposit_authorized"]);
  });

  test("the webhook records the attempt's PaymentIntent first: the request adds nothing", async () => {
    const reservationId = await createReservation();
    const stripe = stripeWithCard();
    stripe.next.push(async (authorization, key) => {
      const answer = await stripe.accept(authorization, key);
      assert.equal(answer.kind, "created");
      if (answer.kind === "created") {
        assert.equal(
          await settle(reservationId, stripe, answer.intent.paymentIntentId),
          "authorized",
        );
      }
      return answer;
    });

    const result = await request(reservationId, stripe);

    assert.equal(result.ok, true);
    const holds = await readHolds(reservationId);
    assert.equal(holds.length, 1);
    assert.equal(holds[0].status, "authorized");
    assert.equal(holds[0].id, stripe.calls[0].request.attemptId);
    assert.deepEqual(await readActivity(reservationId), ["deposit_authorized"]);
  });

  test("the webhook settles an attempt left without an answer: no request calls Stripe again", async () => {
    const reservationId = await createReservation();
    const stripe = stripeWithCard();
    stripe.next.push(stripe.stillRunning);
    assert.equal((await request(reservationId, stripe)).ok, false);
    stripe.finishRunning();
    const [intent] = stripe.held();

    assert.equal(await settle(reservationId, stripe, intent.id), "authorized");
    const again = await request(reservationId, stripe);

    assert.deepEqual(again, { ok: false, error: "errors.stripe.invalidDepositStatus" });
    assert.equal(stripe.calls.length, 1);
    const holds = await readHolds(reservationId);
    assert.equal(holds.length, 1);
    assert.equal(holds[0].id, intent.attemptId);
    assert.equal(holds[0].paymentIntentId, intent.id);
    assert.equal((await readDeposit(reservationId))?.paymentIntentId, intent.id);
  });

  test("a declined card fails the deposit; a later attempt has a new key", async () => {
    const reservationId = await createReservation();
    const stripe = stripeWithCard();
    stripe.next.push(stripe.declined);

    const refused = await request(reservationId, stripe);

    assert.deepEqual(refused, {
      ok: false,
      error: "errors.stripe.authorizationFailed",
      stripe: {
        code: "card_declined",
        declineCode: "generic_decline",
        intentStatus: "requires_payment_method",
      },
    });
    assert.equal((await readDeposit(reservationId))?.status, "failed");
    // The attempt keeps its row, which names the PaymentIntent Stripe made and says
    // it holds nothing: no other PaymentIntent can pass for that attempt's.
    const declined = stripe.intents[0].id;
    assert.deepEqual(await holdStates(reservationId), [["failed", declined]]);
    assert.deepEqual(await readActivity(reservationId), ["deposit_failed"]);
    assert.deepEqual(stripe.held(), []);
    // A failed deposit takes the customer's card again before the store can retry.
    assert.deepEqual(await request(reservationId, stripe), {
      ok: false,
      error: "errors.stripe.invalidDepositStatus",
    });
    assert.equal(stripe.calls.length, 1);

    await setReservation(reservationId, { depositStatus: "card_saved" });
    const retried = await request(reservationId, stripe);

    assert.equal(retried.ok, true);
    assert.equal(stripe.calls.length, 2);
    assert.notEqual(stripe.calls[1].key, stripe.calls[0].key);
    assert.deepEqual(await holdStates(reservationId), [
      ["authorized", stripe.held()[0].id],
      ["failed", declined],
    ]);
  });

  test("a PaymentIntent that is not capturable holds nothing: the deposit failed", async () => {
    const reservationId = await createReservation();
    const stripe = stripeWithCard();
    stripe.next.push(stripe.needsCustomer);

    assert.deepEqual(await request(reservationId, stripe), {
      ok: false,
      error: "errors.stripe.authorizationFailed",
      stripe: { code: null, declineCode: null, intentStatus: "requires_action" },
    });
    assert.equal((await readDeposit(reservationId))?.status, "failed");
    assert.deepEqual(await holdStates(reservationId), [["failed", stripe.intents[0].id]]);
    assert.deepEqual(stripe.held(), []);
  });

  test("a request Stripe refuses outright made nothing: the attempt is closed, the deposit failed", async () => {
    const reservationId = await createReservation();
    const stripe = stripeWithCard();
    // The card was detached at Stripe since the checkout.
    stripe.saveCard(ACCOUNT, "pm_card", "");

    assert.deepEqual(await request(reservationId, stripe), {
      ok: false,
      error: "errors.stripe.authorizationFailed",
      stripe: { code: null, declineCode: null, intentStatus: null },
    });
    assert.equal((await readDeposit(reservationId))?.status, "failed");
    // Kept, closed, with what it was sent with.
    assert.deepEqual(await holdStates(reservationId), [["failed", null]]);
    assert.equal((await readHolds(reservationId))[0].stripeAccountId, ACCOUNT);
    assert.deepEqual(await readActivity(reservationId), ["deposit_failed"]);
    assert.deepEqual(stripe.intents, []);
  });

  test("a hold released then created again is a new attempt with a new key", async () => {
    const reservationId = await createReservation();
    const stripe = stripeWithCard();
    const first = await request(reservationId, stripe);
    assert.equal(first.ok, true);

    assert.deepEqual(await hold.releaseDepositHold(settlement(reservationId), depsOf(stripe)), {
      ok: true,
      amount: 50,
    });
    assert.deepEqual(stripe.held(), []);
    assert.equal((await readDeposit(reservationId))?.status, "released");
    assert.deepEqual(await readActivity(reservationId), ["deposit_authorized", "deposit_released"]);

    await setReservation(reservationId, { depositStatus: "card_saved" });
    const second = await request(reservationId, stripe);

    assert.equal(second.ok, true);
    assert.equal(stripe.calls.length, 2);
    assert.notEqual(stripe.calls[1].key, stripe.calls[0].key);
    assert.notEqual(second.ok && second.paymentIntentId, first.ok && first.paymentIntentId);
    assert.deepEqual(await holdStates(reservationId), [
      ["authorized", second.ok && second.paymentIntentId],
      ["cancelled", first.ok && first.paymentIntentId],
    ]);
    assert.equal(
      (await readDeposit(reservationId))?.paymentIntentId,
      second.ok && second.paymentIntentId,
    );
    assert.deepEqual(
      stripe.held().map((intent) => intent.id),
      [second.ok && second.paymentIntentId],
    );
  });

  test("an attempt left without an answer is asked again as it was sent, whatever changed", async () => {
    const reservationId = await createReservation();
    const stripe = stripeWithCard();
    stripe.next.push(stripe.stillRunning);
    assert.equal((await request(reservationId, stripe)).ok, false);
    stripe.finishRunning();

    // The deposit and the saved card change before the retry.
    await setReservation(reservationId, {
      depositAmount: "80.00",
      stripePaymentMethodId: "pm_other",
    });
    const second = await request(reservationId, stripe);

    assert.equal(second.ok, true);
    assert.deepEqual(stripe.calls[1], stripe.calls[0]);
    assert.equal(stripe.held().length, 1);
    const [row] = await readHolds(reservationId);
    assert.equal(row.amount, "50.00");
    assert.equal(row.grossMinor, 5000);
    // The card that carries the hold.
    assert.equal((await readDeposit(reservationId))?.paymentMethodId, "pm_card");
  });

  test("an attempt is sent again with the customer it stored, whatever the reservation names now", async () => {
    const reservationId = await createReservation();
    const stripe = stripeWithCard();
    stripe.next.push(stripe.stillRunning);
    assert.equal((await request(reservationId, stripe)).ok, false);
    stripe.finishRunning();
    stripe.pagesRead.length = 0;

    await setReservation(reservationId, { stripeCustomerId: "cus_stripe_new" });
    const second = await request(reservationId, stripe);

    assert.equal(second.ok, true);
    assert.deepEqual(
      stripe.calls.map((call) => call.request.customerId),
      ["cus_stripe", "cus_stripe"],
    );
    assert.deepEqual(stripe.pagesRead, []);
    assert.equal(stripe.held().length, 1);
  });

  test("a key Stripe refuses for other parameters: the attempt is looked up, not sent anew", async () => {
    const reservationId = await createReservation();
    const stripe = stripeWithCard();
    stripe.next.push(stripe.stillRunning);
    assert.equal((await request(reservationId, stripe)).ok, false);
    stripe.finishRunning();
    stripe.pagesRead.length = 0;
    // An attempt claimed before its customer was stored is sent with the reservation's.
    await louezDb.db
      .update(louezDb.payments)
      .set({ stripeCustomerId: null })
      .where(eq(louezDb.payments.reservationId, reservationId));

    // The reservation names another Stripe customer: the same key now carries other
    // parameters. The PaymentIntent is still with the customer the card belongs to.
    await setReservation(reservationId, { stripeCustomerId: "cus_stripe_new" });
    const second = await request(reservationId, stripe);

    assert.equal(second.ok, true);
    assert.equal(stripe.calls.length, 2);
    assert.deepEqual(stripe.pagesRead, [{ accountId: ACCOUNT, customerId: "cus_stripe" }]);
    assert.equal(stripe.held().length, 1);
    assert.equal(second.ok && second.paymentIntentId, stripe.held()[0].id);
    assert.equal((await readHolds(reservationId)).length, 1);
  });

  test("once its key may have expired, an attempt is looked up and never sent again", async () => {
    const reservationId = await createReservation();
    const stripe = stripeWithCard();
    stripe.next.push(stripe.stillRunning);
    assert.equal((await request(reservationId, stripe)).ok, false);
    stripe.finishRunning();

    await ageAttempt(reservationId, 30 * HOUR);
    const second = await request(reservationId, stripe);

    assert.equal(second.ok, true);
    assert.equal(stripe.calls.length, 1);
    assert.equal(stripe.held().length, 1);
    assert.equal((await readHolds(reservationId))[0].paymentIntentId, stripe.held()[0].id);
  });

  test("an old attempt Stripe never saw is closed, its row kept, and the request starts a new one", async () => {
    const reservationId = await createReservation();
    const stripe = stripeWithCard();
    stripe.next.push(stripe.neverArrives);
    assert.equal((await request(reservationId, stripe)).ok, false);

    await ageAttempt(reservationId, 30 * HOUR);
    const second = await request(reservationId, stripe);

    assert.equal(second.ok, true);
    assert.equal(stripe.calls.length, 2);
    assert.notEqual(stripe.calls[1].key, stripe.calls[0].key);
    assert.equal(stripe.held().length, 1);
    const holds = await readHolds(reservationId);
    assert.deepEqual(
      holds.map((row) => [row.id, row.status]),
      [
        [stripe.calls[0].request.attemptId, "failed"],
        [stripe.calls[1].request.attemptId, "authorized"],
      ],
    );
  });

  test("an attempt whose hold was cancelled since keeps its row, cancelled, and a new one starts", async () => {
    const reservationId = await createReservation();
    const stripe = stripeWithCard();
    stripe.next.push(stripe.stillRunning);
    assert.equal((await request(reservationId, stripe)).ok, false);
    stripe.finishRunning();
    // Cancelled in Stripe: the replayed answer still says requires_capture.
    const cancelled = stripe.held()[0].id;
    stripe.cancel(ACCOUNT, cancelled);

    const second = await request(reservationId, stripe);

    assert.equal(second.ok, true);
    assert.equal(stripe.calls.length, 3);
    assert.equal(stripe.calls[1].key, stripe.calls[0].key);
    assert.notEqual(stripe.calls[2].key, stripe.calls[0].key);
    assert.equal(stripe.held().length, 1);
    // The cancelled PaymentIntent has a row: an event about it finds it dead.
    assert.deepEqual(await holdStates(reservationId), [
      ["authorized", stripe.held()[0].id],
      ["cancelled", cancelled],
    ]);
    assert.equal((await readDeposit(reservationId))?.paymentIntentId, stripe.held()[0].id);
  });

  test("the customer authorizes meanwhile: the store's authorization is released", async () => {
    const reservationId = await createReservation();
    const stripe = stripeWithCard();
    let customers = "";
    stripe.next.push(async (authorization, key) => {
      const { intent, outcome } = await customerAuthorizes(reservationId, stripe);
      assert.equal(outcome, "authorized");
      customers = intent.id;
      return stripe.accept(authorization, key);
    });

    const result = await request(reservationId, stripe);

    assert.deepEqual(result, { ok: false, error: "errors.stripe.invalidDepositStatus" });
    // The store's authorization has its row before anything cancels it at Stripe:
    // Stripe still holds it, and the row says its release is owed.
    const stores = stripe.held().find((intent) => intent.id !== customers)?.id;
    assert.ok(stores);
    assert.deepEqual(await holdStates(reservationId), [
      ["authorized", customers],
      ["release_owed", stores],
    ]);
    assert.deepEqual(stripe.released, []);

    // The request handed the release to the outbox, which runs once it has answered.
    assert.deepEqual(await runHandedOver(stripe), { sent: 1, failed: 0, skipped: 0 });

    // Stripe holds the customer's authorization and no other.
    assert.deepEqual(
      stripe.held().map((intent) => intent.id),
      [customers],
    );
    assert.deepEqual(stripe.released, [stores]);
    assert.deepEqual(await holdStates(reservationId), [
      ["authorized", customers],
      ["cancelled", stores],
    ]);
    assert.equal((await readDeposit(reservationId))?.paymentIntentId, customers);
  });

  test("the same PaymentIntent recorded twice at once is one hold", async () => {
    const reservationId = await createReservation({ depositStatus: "pending" });
    const stripe = stripeWithCard();
    const intent = stripe.customerAuthorizes({ accountId: ACCOUNT, reservationId });
    const record = () => settle(reservationId, stripe, intent.id);

    const outcomes = await raceOnLockedRow(database, { table: "reservations", id: reservationId }, [
      record,
      record,
    ]);

    assert.deepEqual(outcomes, ["authorized", "authorized"]);
    assert.equal((await readHolds(reservationId)).length, 1);
    assert.deepEqual(await readActivity(reservationId), ["deposit_authorized"]);
  });

  test("a second authorization never replaces the hold the reservation references", async () => {
    const reservationId = await createReservation({ depositStatus: "pending" });
    const stripe = stripeWithCard();
    const one = (await customerAuthorizes(reservationId, stripe)).intent.id;

    const two = await customerAuthorizes(reservationId, stripe);

    assert.equal(two.outcome, "superseded");
    assert.equal((await readDeposit(reservationId))?.paymentIntentId, one);
    // The second has its row before anything cancels it at Stripe: its release is owed,
    // and one outbox row asks for it.
    assert.deepEqual(await holdStates(reservationId), [
      ["authorized", one],
      ["release_owed", two.intent.id],
    ]);
    const [effect, ...others] = await readReleaseEffects(reservationId);
    assert.deepEqual(others, []);
    assert.equal(effect.status, "pending");
    assert.equal(effect.payload.paymentIntentId, two.intent.id);
    assert.equal(effect.payload.accountId, ACCOUNT);
    assert.equal((await runHandedOver(stripe)).sent, 1);
    assert.deepEqual(
      stripe.held().map((intent) => intent.id),
      [one],
    );
  });

  test("a superseded authorization is never taken as the hold, even once the first is gone", async () => {
    const reservationId = await createReservation({ depositStatus: "pending" });
    const stripe = stripeWithCard();
    const one = (await customerAuthorizes(reservationId, stripe)).intent.id;
    // The second authorization is decided against; its cancellation at Stripe has not
    // happened yet.
    const two = await customerAuthorizes(reservationId, stripe);
    assert.equal(two.outcome, "superseded");

    // The first hold is released.
    assert.equal(
      (await hold.releaseDepositHold(settlement(reservationId), depsOf(stripe))).ok,
      true,
    );
    // The second's authorization event is delivered again, twice: it is not adopted,
    // and its release is not asked for a second time.
    assert.equal(await settle(reservationId, stripe, two.intent.id), "superseded");
    assert.equal(await settle(reservationId, stripe, two.intent.id), "superseded");
    assert.equal((await readReleaseEffects(reservationId)).length, 1);
    assert.equal((await readDeposit(reservationId))?.status, "released");

    assert.deepEqual(await runHandedOver(stripe), { sent: 1, failed: 0, skipped: 0 });

    assert.deepEqual(stripe.held(), []);
    assert.equal((await readDeposit(reservationId))?.status, "released");
    assert.deepEqual(await holdStates(reservationId), [
      ["cancelled", one],
      ["cancelled", two.intent.id],
    ]);
  });

  describe("a release Louez owes is the outbox's work", () => {
    /** A reservation that holds the customer's authorization, and a second one decided against. */
    async function supersede(stripe: FakeDepositStripe) {
      const reservationId = await createReservation({ depositStatus: "pending" });
      const kept = (await customerAuthorizes(reservationId, stripe)).intent.id;
      const owed = await customerAuthorizes(reservationId, stripe);
      assert.equal(owed.outcome, "superseded");
      return { reservationId, kept, owed: owed.intent.id };
    }

    test("a release Stripe cannot take is tried again until it passes, and no request sweeps for it", async () => {
      const stripe = stripeWithCard();
      const { reservationId, kept, owed } = await supersede(stripe);
      stripe.failReleases(2);

      // The first run, right after the write: Stripe is down.
      assert.deepEqual(await runHandedOver(stripe), { sent: 0, failed: 1, skipped: 0 });
      assert.equal(stripe.held().length, 2);
      // The row does not say cancelled while Stripe holds the card.
      assert.deepEqual(await holdStates(reservationId), [
        ["authorized", kept],
        ["release_owed", owed],
      ]);
      const [failed] = await readReleaseEffects(reservationId);
      assert.deepEqual([failed.status, failed.attempts], ["failed", 1]);

      // Neither the store's next request nor an event about the hold retries it:
      // only the outbox does, on its own schedule.
      assert.deepEqual(await request(reservationId, stripe), {
        ok: false,
        error: "errors.stripe.invalidDepositStatus",
      });
      assert.equal(await settle(reservationId, stripe, owed), "superseded");
      assert.equal(stripe.releaseCalls.length, 1);
      assert.deepEqual(handedOver, []);

      // The cron's pass, once the retry is due: down again, then through.
      assert.equal((await runCron(reservationId, stripe)).failed, 1);
      assert.equal(stripe.held().length, 2);
      assert.equal((await runCron(reservationId, stripe)).sent, 1);

      assert.deepEqual(stripe.releaseCalls, [owed, owed, owed]);
      assert.deepEqual(
        stripe.held().map((intent) => intent.id),
        [kept],
      );
      assert.deepEqual(await holdStates(reservationId), [
        ["authorized", kept],
        ["cancelled", owed],
      ]);
      const [sent] = await readReleaseEffects(reservationId);
      assert.deepEqual([sent.status, sent.attempts], ["sent", 3]);
      // Released once: nothing is owed, and nothing runs again.
      assert.deepEqual(await runCron(reservationId, stripe), { sent: 0, failed: 0, skipped: 0 });
      assert.equal(stripe.releaseCalls.length, 3);
    });

    test("a process that dies right after recording the debt leaves it to the cron", async () => {
      const stripe = stripeWithCard();
      const { reservationId, kept, owed } = await supersede(stripe);
      // The request never reached its dispatcher.
      handedOver.length = 0;

      assert.equal((await runCron(reservationId, stripe)).sent, 1);

      assert.deepEqual(stripe.released, [owed]);
      assert.deepEqual(await holdStates(reservationId), [
        ["authorized", kept],
        ["cancelled", owed],
      ]);
    });

    test("an authorization Stripe cancelled or captured meanwhile is recorded as such, and the debt ends", async () => {
      const stripe = stripeWithCard();
      const expired = await supersede(stripe);
      const taken = await supersede(stripe);
      // Before the outbox ran: one authorization expired at Stripe, the other was
      // captured from Stripe's dashboard.
      stripe.cancel(ACCOUNT, expired.owed);
      stripe.captureAtStripe(ACCOUNT, taken.owed, 2000);

      assert.deepEqual(await runHandedOver(stripe), { sent: 2, failed: 0, skipped: 0 });

      assert.deepEqual(await holdStates(expired.reservationId), [
        ["authorized", expired.kept],
        ["cancelled", expired.owed],
      ]);
      // The money Stripe took is recorded; the reservation keeps the hold it has.
      assert.deepEqual(await holdStates(taken.reservationId), [
        ["authorized", taken.kept],
        ["completed", taken.owed],
      ]);
      assert.deepEqual(await readCaptures(taken.reservationId), [
        { paymentIntentId: taken.owed, amount: "20.00", status: "completed" },
      ]);
      assert.deepEqual(await readDeposit(taken.reservationId), {
        status: "authorized",
        paymentIntentId: taken.kept,
        paymentMethodId: "pm_customer",
      });
    });

    test("the webhook hears of the release first: the outbox row finds nothing owed", async () => {
      const stripe = stripeWithCard();
      const { reservationId, owed } = await supersede(stripe);
      const [effect] = await readReleaseEffects(reservationId);
      stripe.cancel(ACCOUNT, owed);
      assert.equal(await settle(reservationId, stripe, owed), "released");

      assert.deepEqual(await runHandedOver(stripe), { sent: 0, failed: 0, skipped: 1 });
      assert.deepEqual(stripe.releaseCalls, []);
      // Done, with nothing left to do: the cron never runs it again.
      assert.equal((await outbox.readEffects([effect.id]))[0].status, "cancelled");
    });

    test("the outbox gives up after its attempts: the row still says the release is owed", async () => {
      const stripe = stripeWithCard();
      const { reservationId, kept, owed } = await supersede(stripe);
      handedOver.length = 0;
      stripe.failReleases(Number.POSITIVE_INFINITY);

      for (let run = 0; run < outbox.EFFECT_MAX_ATTEMPTS + 2; run++) {
        await runCron(reservationId, stripe);
      }

      // Bounded: no call past the last attempt.
      assert.equal(stripe.releaseCalls.length, outbox.EFFECT_MAX_ATTEMPTS);
      const [effect] = await readReleaseEffects(reservationId);
      assert.deepEqual([effect.status, effect.attempts], ["abandoned", outbox.EFFECT_MAX_ATTEMPTS]);
      // Stripe holds it, and Louez does not say otherwise: the inbox shows it
      // (packages/api services/inbox.ts, `deposit_release_failed`).
      assert.equal(stripe.held().length, 2);
      assert.deepEqual(await holdStates(reservationId), [
        ["authorized", kept],
        ["release_owed", owed],
      ]);
    });

    /** The cron's pass over the debts, as far as this reservation's go. */
    async function requeue(reservationId: string) {
      const ids = await holdWrites.requeueOwedReleases(louezDb.db, 1000);
      const ours = new Set((await readReleaseEffects(reservationId)).map((row) => row.id));
      return ids.filter((id) => ours.has(id));
    }

    test("a row an instance without its sender abandoned: the debt gets a new row a day later, and is released", async () => {
      const stripe = stripeWithCard();
      const { reservationId, kept, owed } = await supersede(stripe);
      handedOver.length = 0;
      // An instance still running the previous code claims the row and has no sender
      // for it, every time, until the outbox gives up.
      const [first] = await readReleaseEffects(reservationId);
      for (let run = 0; run < outbox.EFFECT_MAX_ATTEMPTS + 1; run++) {
        await louezDb.db
          .update(louezDb.apiEffects)
          .set({ nextAttemptAt: sql`NOW(3) - INTERVAL 1 SECOND` })
          .where(eq(louezDb.apiEffects.id, first.id));
        await outbox.dispatchEffects([first.id], {} as ApiEffectSenders);
      }
      assert.equal((await outbox.readEffects([first.id]))[0].status, "abandoned");
      assert.deepEqual(stripe.releaseCalls, []);

      // Within a day of the last row: nothing more.
      assert.deepEqual(await requeue(reservationId), []);

      await louezDb.db
        .update(louezDb.apiEffects)
        .set({ createdAt: sql`NOW(3) - INTERVAL 25 HOUR` })
        .where(eq(louezDb.apiEffects.id, first.id));
      const added = await requeue(reservationId);
      assert.equal(added.length, 1);
      // One row per debt: the next pass finds it waiting.
      assert.deepEqual(await requeue(reservationId), []);

      assert.deepEqual(await outbox.dispatchEffects(added, sendersOf(stripe)), {
        sent: 1,
        failed: 0,
        skipped: 0,
      });
      assert.deepEqual(stripe.released, [owed]);
      assert.deepEqual(await holdStates(reservationId), [
        ["authorized", kept],
        ["cancelled", owed],
      ]);
      // Nothing is owed any more: nothing is added again.
      assert.deepEqual(await requeue(reservationId), []);
    });

    test("a debt whose outbox row the retention deleted gets a new one", async () => {
      const stripe = stripeWithCard();
      const { reservationId, kept, owed } = await supersede(stripe);
      handedOver.length = 0;
      const [first] = await readReleaseEffects(reservationId);
      await louezDb.db.delete(louezDb.apiEffects).where(eq(louezDb.apiEffects.id, first.id));

      const added = await requeue(reservationId);

      assert.equal(added.length, 1);
      assert.deepEqual(
        (await readReleaseEffects(reservationId)).map((row) => row.payload),
        [
          {
            reservationId,
            paymentId: first.payload.paymentId,
            accountId: ACCOUNT,
            paymentIntentId: owed,
          },
        ],
      );
      await outbox.dispatchEffects(added, sendersOf(stripe));
      assert.deepEqual(await holdStates(reservationId), [
        ["authorized", kept],
        ["cancelled", owed],
      ]);
    });
  });

  test("a reservation that cannot take a hold is refused before Stripe", async () => {
    const stripe = stripeWithCard();
    const cases = [
      [await createReservation({ paymentMethodId: null }), "errors.stripe.noSavedCard"],
      [await createReservation({ customerId: null }), "errors.stripe.noSavedCard"],
      [await createReservation({ depositStatus: "pending" }), "errors.stripe.invalidDepositStatus"],
      [await createReservation({ depositAmount: "0.00" }), "errors.stripe.noDepositRequired"],
    ] as const;

    for (const [reservationId, error] of cases) {
      assert.deepEqual(await request(reservationId, stripe), { ok: false, error });
      assert.deepEqual(await readHolds(reservationId), []);
    }
    // Another store's reservation does not exist for this one.
    const reservationId = await createReservation();
    assert.deepEqual(
      await hold.authorizeDepositHold(
        {
          reservationId,
          storeId: "store_other",
          stripeAccountId: ACCOUNT,
          storeSettings: null,
          actorUserId: null,
        },
        depsOf(stripe),
      ),
      { ok: false, error: "errors.reservationNotFound" },
    );
    assert.equal(stripe.calls.length, 0);
  });

  test("an archived reservation takes no new hold, and one archived while the request waits for its lock is read as archived", async () => {
    const stripe = stripeWithCard();
    const archived = await createReservation();
    await louezDb.db
      .update(louezDb.reservations)
      .set({ archivedAt: new Date() })
      .where(eq(louezDb.reservations.id, archived));
    assert.deepEqual(await request(archived, stripe), {
      ok: false,
      error: "errors.reservationArchived",
    });
    assert.deepEqual(await readHolds(archived), []);

    // The archive holds the reservation's lock while it archives: the request, waiting
    // for it, reads the reservation as archived and asks Stripe nothing.
    const meanwhile = await createReservation();
    const [answer] = await raceOnOpenTransaction(
      database,
      async (holder) => {
        await holder.query("SELECT id FROM reservations WHERE id = ? FOR UPDATE", [meanwhile]);
        await holder.query("UPDATE reservations SET archived_at = UTC_TIMESTAMP() WHERE id = ?", [
          meanwhile,
        ]);
      },
      [() => request(meanwhile, stripe)],
    );
    assert.deepEqual(answer, { ok: false, error: "errors.reservationArchived" });
    assert.deepEqual(await readHolds(meanwhile), []);
    assert.equal(stripe.calls.length, 0);
  });

  test("each write about a hold marks the reservation for the billing service", async () => {
    const env = { billing: process.env.LOUEZ_BILLING, url: process.env.BILLING_SERVICE_URL };
    process.env.LOUEZ_BILLING = "cloud";
    process.env.BILLING_SERVICE_URL = "http://localhost:3100";
    const readMark = async (reservationId: string) => {
      const q = louezDb.billingSyncQueue;
      const [row] = await louezDb.db
        .select({ version: q.version })
        .from(q)
        .where(and(eq(q.aggregateType, "reservation"), eq(q.aggregateId, reservationId)));
      return row?.version ?? 0;
    };
    try {
      const stripe = stripeWithCard();
      const captured = await createReservation();
      const released = await createReservation();

      assert.equal((await request(captured, stripe)).ok, true);
      assert.equal((await request(released, stripe)).ok, true);
      const authorized = [await readMark(captured), await readMark(released)];
      await hold.captureDepositHold(
        { ...settlement(captured), amount: "10", reason: "scratch" },
        depsOf(stripe),
      );
      await hold.releaseDepositHold(settlement(released), depsOf(stripe));

      assert.ok(authorized[0] > 0 && authorized[1] > 0);
      assert.ok((await readMark(captured)) > authorized[0]);
      assert.ok((await readMark(released)) > authorized[1]);
    } finally {
      for (const [name, value] of [
        ["LOUEZ_BILLING", env.billing],
        ["BILLING_SERVICE_URL", env.url],
      ] as const) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
    }
  });

  describe("an attempt is settled on the account it was sent to", () => {
    test("the store changed connected accounts: the retry asks the first account, and its hold is recorded", async () => {
      const reservationId = await createReservation();
      const stripe = stripeWithCard();
      stripe.next.push(stripe.stillRunning);
      assert.equal((await request(reservationId, stripe)).ok, false);
      stripe.finishRunning();
      assert.equal(stripe.held(ACCOUNT).length, 1);

      // The store disconnects that account and connects another, which knows neither
      // the customer nor the card.
      const second = await request(reservationId, stripe, { accountId: NEXT_ACCOUNT });

      assert.equal(stripe.calls[1].request.accountId, ACCOUNT);
      assert.equal(second.ok && second.paymentIntentId, stripe.held(ACCOUNT)[0].id);
      assert.deepEqual(stripe.held(NEXT_ACCOUNT), []);
      const [row] = await readHolds(reservationId);
      assert.equal(row.status, "authorized");
      assert.equal(row.stripeAccountId, ACCOUNT);
      assert.equal(row.paymentIntentId, stripe.held(ACCOUNT)[0].id);
      assert.equal((await readDeposit(reservationId))?.status, "authorized");
    });

    test("a hold left on the first account is captured and released there", async () => {
      const stripe = stripeWithCard();
      const captured = await createReservation();
      const released = await createReservation();
      assert.equal((await request(captured, stripe)).ok, true);
      assert.equal((await request(released, stripe)).ok, true);

      // The store is on another account now, or on none.
      const capture = await hold.captureDepositHold(
        { ...settlement(captured, NEXT_ACCOUNT), amount: "20", reason: "broken wheel" },
        depsOf(stripe),
      );
      const release = await hold.releaseDepositHold(settlement(released, null), depsOf(stripe));

      assert.equal(capture.ok && capture.amountCapturedMinor, 2000);
      assert.equal(release.ok, true);
      assert.deepEqual(stripe.held(), []);
      assert.equal((await readDeposit(captured))?.status, "captured");
      assert.equal((await readDeposit(released))?.status, "released");
    });

    /** The checkout that saved the reservation's card, paid on `accountId`. */
    const checkoutSavedCard = (reservationId: string, accountId: string) =>
      louezDb.db.insert(louezDb.payments).values({
        id: `pay_saved_${++counter}`,
        reservationId,
        amount: "100.00",
        type: "rental",
        method: "stripe",
        status: "completed",
        stripeCheckoutSessionId: `cs_saved_${counter}`,
        stripePaymentIntentId: `pi_saved_${counter}`,
        stripePaymentMethodId: "pm_card",
        stripeAccountId: accountId,
        currency: "EUR",
      });

    test("a card saved before the store moved accounts: the hold is asked on the account that saved it", async () => {
      const reservationId = await createReservation();
      await checkoutSavedCard(reservationId, ACCOUNT);
      const stripe = stripeWithCard();

      // The store is on its new account now, which knows neither the customer nor the card.
      const result = await request(reservationId, stripe, { accountId: NEXT_ACCOUNT });

      assert.equal(result.ok, true);
      assert.equal(stripe.calls[0].request.accountId, ACCOUNT);
      assert.equal((await readHolds(reservationId))[0].stripeAccountId, ACCOUNT);
      assert.equal(stripe.held(ACCOUNT).length, 1);
      assert.deepEqual(stripe.held(NEXT_ACCOUNT), []);
      assert.equal((await readDeposit(reservationId))?.status, "authorized");
      assert.equal(
        await hold.resolveSavedCardAccount(louezDb.db, {
          reservationId,
          stripePaymentMethodId: "pm_card",
          fallbackStoreAccountId: NEXT_ACCOUNT,
        }),
        ACCOUNT,
      );
    });

    test("the account that saved the card refuses the platform: the deposit fails, and the customer is asked again on the store's account", async () => {
      const reservationId = await createReservation();
      await checkoutSavedCard(reservationId, ACCOUNT);
      const stripe = stripeWithCard();
      stripe.next.push(async () => ({
        kind: "refused",
        paymentIntentId: null,
        message: "the platform has no access to the connected account (account_invalid)",
      }));

      assert.deepEqual(await request(reservationId, stripe, { accountId: NEXT_ACCOUNT }), {
        ok: false,
        error: "errors.stripe.authorizationFailed",
        stripe: { code: null, declineCode: null, intentStatus: null },
      });
      // Never left `card_saved` on a card nothing can hold.
      assert.equal((await readDeposit(reservationId))?.status, "failed");
      assert.deepEqual(await holdStates(reservationId), [["failed", null]]);

      const emails: unknown[] = [];
      const store = {
        id: STORE,
        slug: "deposit-hold",
        settings: { currency: "EUR" },
        stripeAccountId: NEXT_ACCOUNT,
        stripeChargesEnabled: true,
      };
      const asked = await authorizationRequest.requestDepositAuthorizationAfterLeftAccountFailure(
        {
          database: louezDb.db,
          emailConfigured: () => true,
          sendEmail: async (message) => {
            emails.push(message);
          },
        },
        { store, reservationId, actorUserId: null },
      );

      assert.ok(asked.requested);
      assert.equal(asked.emailSent, true);
      const token = asked.authorizationUrl.match(/\?token=([\w-]{64})$/)?.[1];
      assert.ok(asked.authorizationUrl.includes(`/authorize-deposit/${reservationId}?token=`));
      const [code] = await louezDb.db
        .select({
          reservationId: louezDb.verificationCodes.reservationId,
          storeId: louezDb.verificationCodes.storeId,
          expiresAt: louezDb.verificationCodes.expiresAt,
        })
        .from(louezDb.verificationCodes)
        .where(eq(louezDb.verificationCodes.token, token ?? ""));
      assert.equal(code?.reservationId, reservationId);
      assert.equal(code?.storeId, STORE);
      const days = ((code?.expiresAt.getTime() ?? 0) - Date.now()) / DAY;
      assert.ok(days > 6.99 && days < 7.01, String(days));
      // `createReservation` numbers the reservation and its customer alike.
      const serial = reservationId.slice("res_".length);
      assert.deepEqual(emails, [
        {
          to: `cus_${serial}@example.test`,
          reservation: { id: reservationId, number: `N-${serial}`, currency: "EUR", locale: null },
          customer: { firstName: "Ada", lastName: "Lovelace" },
          depositAmount: 50,
          authorizationUrl: asked.authorizationUrl,
        },
      ]);
      assert.deepEqual(await readActivity(reservationId), ["access_link_sent", "deposit_failed"]);

      // The customer authorizes it on the store's account of today: it is the hold.
      await louezDb.db
        .update(louezDb.stores)
        .set({ stripeAccountId: NEXT_ACCOUNT })
        .where(eq(louezDb.stores.id, STORE));
      try {
        const intent = stripe.customerAuthorizes({ accountId: NEXT_ACCOUNT, reservationId });
        assert.equal(await settle(reservationId, stripe, intent.id, NEXT_ACCOUNT), "authorized");
        assert.equal((await readDeposit(reservationId))?.status, "authorized");
      } finally {
        await louezDb.db
          .update(louezDb.stores)
          .set({ stripeAccountId: ACCOUNT })
          .where(eq(louezDb.stores.id, STORE));
      }
    });

    test("the customer is asked again only for a failed deposit whose card the store's account cannot hold", async () => {
      const deps = {
        database: louezDb.db,
        emailConfigured: () => false,
        sendEmail: async () => {
          throw new Error("no email is sent");
        },
      };
      const store = {
        id: STORE,
        slug: "deposit-hold",
        settings: { currency: "EUR" },
        stripeAccountId: NEXT_ACCOUNT,
        stripeChargesEnabled: true,
      };
      const ask = (reservationId: string, overrides: Partial<typeof store> = {}) =>
        authorizationRequest.requestDepositAuthorizationAfterLeftAccountFailure(deps, {
          store: { ...store, ...overrides },
          reservationId,
          actorUserId: null,
        });

      // Saved on the store's account of today: the store asks again itself, as before.
      const onActive = await createReservation({ depositStatus: "failed" });
      await checkoutSavedCard(onActive, NEXT_ACCOUNT);
      assert.deepEqual(await ask(onActive), { requested: false });
      // Not failed: the card may still be held.
      const saved = await createReservation();
      await checkoutSavedCard(saved, ACCOUNT);
      assert.deepEqual(await ask(saved), { requested: false });
      // The store's account takes no charges: its page would refuse.
      const failed = await createReservation({ depositStatus: "failed" });
      await checkoutSavedCard(failed, ACCOUNT);
      assert.deepEqual(await ask(failed, { stripeChargesEnabled: false }), { requested: false });

      // Without email, the link is made all the same, for the store to send.
      const asked = await ask(failed);
      assert.ok(asked.requested);
      assert.equal(asked.emailSent, false);
      assert.deepEqual(await readActivity(failed), ["access_link_sent"]);
    });

    test("an archived reservation is sent no new link, even one archived while the link waits for its lock", async () => {
      const deps = {
        database: louezDb.db,
        emailConfigured: () => true,
        sendEmail: async () => {
          throw new Error("no email is sent");
        },
      };
      const store = {
        id: STORE,
        slug: "deposit-hold",
        settings: { currency: "EUR" },
        stripeAccountId: NEXT_ACCOUNT,
        stripeChargesEnabled: true,
      };
      const ask = (reservationId: string) =>
        authorizationRequest.requestDepositAuthorizationAfterLeftAccountFailure(deps, {
          store,
          reservationId,
          actorUserId: null,
        });
      const linksOf = (reservationId: string) =>
        louezDb.db
          .select({ id: louezDb.verificationCodes.id })
          .from(louezDb.verificationCodes)
          .where(eq(louezDb.verificationCodes.reservationId, reservationId));

      const archived = await createReservation({ depositStatus: "failed" });
      await checkoutSavedCard(archived, ACCOUNT);
      await louezDb.db
        .update(louezDb.reservations)
        .set({ archivedAt: new Date() })
        .where(eq(louezDb.reservations.id, archived));
      assert.deepEqual(await ask(archived), { requested: false });
      assert.deepEqual(await linksOf(archived), []);
      assert.deepEqual(await readActivity(archived), []);

      const meanwhile = await createReservation({ depositStatus: "failed" });
      await checkoutSavedCard(meanwhile, ACCOUNT);
      const [answer] = await raceOnOpenTransaction(
        database,
        async (holder) => {
          await holder.query("SELECT id FROM reservations WHERE id = ? FOR UPDATE", [meanwhile]);
          await holder.query("UPDATE reservations SET archived_at = UTC_TIMESTAMP() WHERE id = ?", [
            meanwhile,
          ]);
        },
        [() => ask(meanwhile)],
      );
      assert.deepEqual(answer, { requested: false });
      assert.deepEqual(await linksOf(meanwhile), []);
      assert.deepEqual(await readActivity(meanwhile), []);
    });

    test("a lookup reads the attempt's account only", async () => {
      const reservationId = await createReservation();
      const stripe = stripeWithCard();
      stripe.next.push(stripe.neverArrives);
      assert.equal((await request(reservationId, stripe)).ok, false);
      const attemptId = stripe.calls[0].request.attemptId;
      // Another account holds a PaymentIntent that names the same attempt and customer.
      stripe.createIntent({
        accountId: NEXT_ACCOUNT,
        customerId: "cus_stripe",
        paymentMethodId: "pm_card",
        amountMinor: 5000,
        currency: "EUR",
        status: "requires_capture",
        attemptId,
        reservationId,
      });
      stripe.pagesRead.length = 0;

      await ageAttempt(reservationId, 30 * HOUR);
      const second = await request(reservationId, stripe);

      // Nothing answers the attempt on its own account: a new one starts there.
      assert.deepEqual(stripe.pagesRead, [{ accountId: ACCOUNT, customerId: "cus_stripe" }]);
      assert.equal(second.ok, true);
      assert.equal(stripe.held(ACCOUNT).length, 1);
      assert.equal((await readHolds(reservationId))[0].stripeAccountId, ACCOUNT);
      await assert.rejects(stripe.port.readIntent(ACCOUNT, stripe.held(NEXT_ACCOUNT)[0].id));
    });
  });

  describe("an answer that tells nothing never ends an attempt", () => {
    test("a Stripe 500 that Stripe turns into an authorization later: one hold, never a second attempt", async () => {
      const reservationId = await createReservation();
      const stripe = stripeWithCard();
      stripe.next.push(stripe.serverError("later"));

      // The 500 itself proves nothing: the attempt is kept.
      assert.deepEqual(await request(reservationId, stripe), {
        ok: false,
        error: "errors.stripe.authorizationUnconfirmed",
      });
      // The key now only ever answers that 500, and Stripe lists no PaymentIntent:
      // that is no proof either. The attempt stays, and nothing else is asked for.
      for (let retry = 0; retry < 3; retry++) {
        assert.deepEqual(await request(reservationId, stripe), {
          ok: false,
          error: "errors.stripe.authorizationUnconfirmed",
        });
      }
      assert.deepEqual(await holdStates(reservationId), [["pending", null]]);
      assert.equal((await readDeposit(reservationId))?.status, "card_saved");
      assert.deepEqual(await readActivity(reservationId), []);
      assert.deepEqual(new Set(stripe.calls.map((call) => call.key)).size, 1);

      // Stripe reconciles the request it answered 500 to: the authorization exists.
      const [reconciled] = stripe.reconcile();
      assert.deepEqual(stripe.held(), [reconciled]);

      const recovered = await request(reservationId, stripe);

      assert.deepEqual(recovered, {
        ok: true,
        paymentIntentId: reconciled.id,
        amount: 50,
        currency: "EUR",
      });
      assert.deepEqual(new Set(stripe.calls.map((call) => call.key)).size, 1);
      // One hold at Stripe, on the attempt's row.
      assert.deepEqual(stripe.held(), [reconciled]);
      const [row, ...others] = await readHolds(reservationId);
      assert.deepEqual(others, []);
      assert.deepEqual(
        [row.id, row.status, row.paymentIntentId],
        [reconciled.attemptId, "authorized", reconciled.id],
      );
      assert.equal((await readDeposit(reservationId))?.paymentIntentId, reconciled.id);
    });

    test("the webhook brings the authorization Stripe reconciled, onto the attempt's row", async () => {
      const reservationId = await createReservation();
      const stripe = stripeWithCard();
      stripe.next.push(stripe.serverError("later"));
      assert.equal((await request(reservationId, stripe)).ok, false);
      assert.equal((await request(reservationId, stripe)).ok, false);
      const [reconciled] = stripe.reconcile();

      assert.equal(await settle(reservationId, stripe, reconciled.id), "authorized");

      assert.deepEqual(await holdStates(reservationId), [["authorized", reconciled.id]]);
      // The store's next click finds the hold, and calls nobody.
      const calls = stripe.calls.length;
      assert.deepEqual(await request(reservationId, stripe), {
        ok: false,
        error: "errors.stripe.invalidDepositStatus",
      });
      assert.equal(stripe.calls.length, calls);
      assert.equal(stripe.held().length, 1);
    });

    test("a Stripe 500 that never becomes anything: the attempt is kept while its key lives, and replaced only after", async () => {
      const reservationId = await createReservation();
      const stripe = stripeWithCard();
      stripe.next.push(stripe.serverError("never"));
      assert.equal((await request(reservationId, stripe)).ok, false);

      // An hour before the key's life is over, counted from the last request: the
      // attempt is too old to send again, and still not proven empty.
      await ageAttempt(reservationId, 23 * HOUR + 30 * MINUTE);
      assert.deepEqual(await request(reservationId, stripe), {
        ok: false,
        error: "errors.stripe.authorizationUnconfirmed",
      });
      assert.equal(stripe.calls.length, 1);
      assert.deepEqual(await holdStates(reservationId), [["pending", null]]);

      // Past it, Stripe can no longer make anything of that request, and a complete
      // listing shows nothing: the attempt is over, and the request starts a new one.
      await ageAttempt(reservationId, HOUR);
      const second = await request(reservationId, stripe);

      assert.equal(second.ok, true);
      assert.equal(stripe.calls.length, 2);
      assert.notEqual(stripe.calls[1].key, stripe.calls[0].key);
      assert.equal(stripe.held().length, 1);
      assert.deepEqual(await holdStates(reservationId), [
        ["authorized", stripe.held()[0].id],
        ["failed", null],
      ]);
    });

    test("a Stripe 500 reconciled after its attempt was closed, on an account the store left: recorded, and released", async () => {
      const reservationId = await createReservation();
      const stripe = stripeWithCard();
      stripe.saveCard(NEXT_ACCOUNT, "pm_card", "cus_stripe");
      stripe.next.push(stripe.serverError("later"));
      assert.equal((await request(reservationId, stripe)).ok, false);
      const [first] = await readHolds(reservationId);

      // The store moves to another account; more than a day later, the first account's
      // listing is complete and empty: the attempt is closed, and a new one authorized.
      await louezDb.db
        .update(louezDb.stores)
        .set({ stripeAccountId: NEXT_ACCOUNT })
        .where(eq(louezDb.stores.id, STORE));
      try {
        await ageAttempt(reservationId, 25 * HOUR);
        const second = await request(reservationId, stripe, { accountId: NEXT_ACCOUNT });
        assert.equal(second.ok, true);

        // Stripe reconciles the first request after all; its webhook comes from the
        // account the store left.
        const [late] = stripe.reconcile();
        assert.equal(late.attemptId, first.id);
        assert.equal(await settle(reservationId, stripe, late.id, ACCOUNT), "superseded");
        assert.equal(stripe.held().length, 2);
        assert.deepEqual(await holdStates(reservationId), [
          ["authorized", stripe.held(NEXT_ACCOUNT)[0].id],
          ["release_owed", late.id],
        ]);
        assert.equal(
          (await readHolds(reservationId)).find((row) => row.id === first.id)?.stripeAccountId,
          ACCOUNT,
        );

        // The outbox releases it on the account it was made on.
        await runHandedOver(stripe);
        assert.deepEqual(stripe.released, [late.id]);
        assert.deepEqual(await holdStates(reservationId), [
          ["authorized", stripe.held(NEXT_ACCOUNT)[0].id],
          ["cancelled", late.id],
        ]);
      } finally {
        await louezDb.db
          .update(louezDb.stores)
          .set({ stripeAccountId: ACCOUNT })
          .where(eq(louezDb.stores.id, STORE));
      }
    });

    test("a closed attempt whose PaymentIntent shows up while the reservation holds none becomes the hold", async () => {
      const reservationId = await createReservation();
      const stripe = stripeWithCard();
      stripe.next.push(stripe.serverError("later"));
      assert.equal((await request(reservationId, stripe)).ok, false);
      await ageAttempt(reservationId, 25 * HOUR);
      // The next request finds a complete, empty listing and closes the attempt; the
      // card is then declined, so the reservation holds nothing.
      stripe.next.push(stripe.declined);
      assert.equal((await request(reservationId, stripe)).ok, false);
      const closed = (await readHolds(reservationId)).find(
        (row) => row.id === stripe.calls[0].request.attemptId,
      );
      assert.equal(closed?.status, "failed");

      const [late] = stripe.reconcile();
      assert.equal(await settle(reservationId, stripe, late.id), "authorized");
      assert.deepEqual(await readDeposit(reservationId), {
        status: "authorized",
        paymentIntentId: late.id,
        paymentMethodId: "pm_card",
      });
    });

    for (const listing of ["comes back empty", "fails"] as const) {
      test(`the webhook records the hold while the request's lookup ${listing}: the request answers the recorded hold`, async () => {
        const reservationId = await createReservation();
        const stripe = stripeWithCard();
        stripe.next.push(stripe.lostAnswer);
        let pages = 0;
        const port: DepositHoldStripe = {
          ...stripe.port,
          listCustomerIntents: async () => {
            pages++;
            const [made] = stripe.intents;
            assert.equal(await settle(reservationId, stripe, made.id), "authorized");
            if (listing === "fails") throw new Error("Stripe is down");
            return { intents: [], hasMore: false };
          },
        };

        const answer = await hold.authorizeDepositHold(
          {
            reservationId,
            storeId: STORE,
            stripeAccountId: ACCOUNT,
            storeSettings: { currency: "EUR" },
            actorUserId: null,
          },
          { ...depsOf(stripe), stripe: port },
        );

        const [made] = stripe.intents;
        assert.deepEqual(answer, {
          ok: true,
          paymentIntentId: made.id,
          amount: 50,
          currency: "EUR",
        });
        // No call to Stripe beyond the request and its one page.
        assert.equal(stripe.calls.length, 1);
        assert.equal(pages, 1);
        assert.deepEqual(await holdStates(reservationId), [["authorized", made.id]]);
      });
    }

    test("a Stripe 500 that authorized all the same: the hold is found and recorded", async () => {
      const reservationId = await createReservation();
      const stripe = stripeWithCard();
      stripe.next.push(stripe.serverError("now"));

      const result = await request(reservationId, stripe);

      assert.equal(stripe.calls.length, 1);
      assert.equal(stripe.held().length, 1);
      assert.equal(result.ok && result.paymentIntentId, stripe.held()[0].id);
      assert.deepEqual(await holdStates(reservationId), [["authorized", stripe.held()[0].id]]);
    });

    test("a refusal of a request sent again deletes no attempt whose hold exists", async () => {
      const reservationId = await createReservation();
      const stripe = stripeWithCard();
      stripe.next.push(stripe.stillRunning);
      assert.equal((await request(reservationId, stripe)).ok, false);
      stripe.finishRunning();
      // The retry is refused, as a request that reaches an account without the card is.
      stripe.next.push(async () => ({
        kind: "refused",
        paymentIntentId: null,
        message: "No such PaymentMethod: 'pm_card'",
      }));

      const second = await request(reservationId, stripe);

      assert.equal(second.ok && second.paymentIntentId, stripe.held()[0].id);
      assert.deepEqual(await holdStates(reservationId), [["authorized", stripe.held()[0].id]]);
    });

    test("a refusal of a request sent again, with nothing at Stripe, ends the attempt as failed", async () => {
      const reservationId = await createReservation();
      const stripe = stripeWithCard();
      stripe.next.push(stripe.neverArrives);
      assert.equal((await request(reservationId, stripe)).ok, false);
      stripe.next.push(async () => ({
        kind: "refused",
        paymentIntentId: null,
        message: "No such PaymentMethod: 'pm_card'",
      }));

      assert.deepEqual(await request(reservationId, stripe), {
        ok: false,
        error: "errors.stripe.authorizationFailed",
        stripe: { code: null, declineCode: null, intentStatus: null },
      });
      assert.deepEqual(await holdStates(reservationId), [["failed", null]]);
      assert.equal((await readDeposit(reservationId))?.status, "failed");
      assert.deepEqual(stripe.held(), []);
    });
  });

  describe("the store closes an attempt Stripe has not confirmed", () => {
    const STORE_USER = "user_store_owner";
    const resolve = (reservationId: string, stripe: FakeDepositStripe) =>
      hold.resolveUnconfirmedAttempt(
        { reservationId, storeId: STORE, actorUserId: STORE_USER },
        depsOf(stripe),
      );

    /** An attempt nothing can settle: claimed before its customer was stored, its card detached since. */
    async function stuckAttempt(stripe: FakeDepositStripe) {
      const reservationId = await createReservation();
      stripe.next.push(stripe.neverArrives);
      assert.equal((await request(reservationId, stripe)).ok, false);
      await louezDb.db
        .update(louezDb.payments)
        .set({ stripeCustomerId: null })
        .where(eq(louezDb.payments.reservationId, reservationId));
      await ageAttempt(reservationId, 9 * DAY);
      stripe.saveCard(ACCOUNT, "pm_card", "");
      // Stuck: no request can settle it, whatever its age.
      assert.deepEqual(await request(reservationId, stripe), {
        ok: false,
        error: "errors.stripe.authorizationUnconfirmed",
      });
      return reservationId;
    }

    test("nothing found: the attempt nothing could settle is closed, who closed it is recorded, and a new hold can be asked", async () => {
      const stripe = stripeWithCard();
      const reservationId = await stuckAttempt(stripe);
      const [attempt] = await readHolds(reservationId);

      assert.deepEqual(await resolve(reservationId, stripe), {
        ok: true,
        outcome: "closed",
        paymentIntentId: null,
      });

      assert.deepEqual(await holdStates(reservationId), [["failed", null]]);
      // The deposit is not failed: the card is still saved, and nothing was declined.
      assert.equal((await readDeposit(reservationId))?.status, "card_saved");
      const a = louezDb.reservationActivity;
      const lines = await louezDb.db
        .select({ type: a.activityType, userId: a.userId, metadata: a.metadata })
        .from(a)
        .where(eq(a.reservationId, reservationId));
      assert.deepEqual(
        lines.map((line) => [
          line.type,
          line.userId,
          line.metadata?.closedBy,
          line.metadata?.attemptId,
        ]),
        [["deposit_failed", STORE_USER, "store", attempt.id]],
      );

      stripe.saveCard(ACCOUNT, "pm_card", "cus_stripe");
      const next = await request(reservationId, stripe);
      assert.equal(next.ok, true);
      assert.notEqual(stripe.calls.at(-1)?.request.attemptId, attempt.id);
      // Asked again: nothing is left to close.
      assert.deepEqual(await resolve(reservationId, stripe), {
        ok: false,
        error: "no_unconfirmed_attempt",
      });
    });

    test("Louez's own lookup finds the hold: it is recorded, and the answer says so", async () => {
      const reservationId = await createReservation();
      const stripe = stripeWithCard();
      stripe.next.push(stripe.serverError("later"));
      assert.equal((await request(reservationId, stripe)).ok, false);
      const [late] = stripe.reconcile();

      assert.deepEqual(await resolve(reservationId, stripe), {
        ok: true,
        outcome: "authorized",
        paymentIntentId: late.id,
      });
      assert.deepEqual(await holdStates(reservationId), [["authorized", late.id]]);
      assert.equal((await readDeposit(reservationId))?.status, "authorized");
    });

    test("a request that never reached Stripe: the store's word closes it at once", async () => {
      const reservationId = await createReservation();
      const stripe = stripeWithCard();
      stripe.next.push(stripe.neverArrives);
      assert.equal((await request(reservationId, stripe)).ok, false);

      assert.equal((await resolve(reservationId, stripe)).ok, true);
      assert.equal((await request(reservationId, stripe)).ok, true);
      assert.equal(stripe.held().length, 1);
    });

    test("a closed attempt Stripe made a hold of after all is recorded and released when the reservation holds another", async () => {
      const reservationId = await createReservation();
      const stripe = stripeWithCard();
      stripe.next.push(stripe.serverError("later"));
      assert.equal((await request(reservationId, stripe)).ok, false);
      // The listing is complete and empty, and Stripe has not reconciled yet: the store
      // closes the attempt in good faith, and a new hold is authorized.
      assert.equal((await resolve(reservationId, stripe)).ok, true);
      const kept = await request(reservationId, stripe);
      assert.equal(kept.ok, true);

      const [late] = stripe.reconcile();
      assert.equal(await settle(reservationId, stripe, late.id), "superseded");
      await runHandedOver(stripe);

      assert.deepEqual(stripe.released, [late.id]);
      assert.deepEqual(
        stripe.held().map((intent) => intent.id),
        [kept.ok && kept.paymentIntentId],
      );
    });

    test("the PaymentIntent of an attempt no lookup could reach, told by Stripe once closed, is captured and released as any hold", async () => {
      const stripe = stripeWithCard();
      const captured = await stuckAttempt(stripe);
      const released = await stuckAttempt(stripe);
      const madeOf = async (reservationId: string) => {
        const [attempt] = await readHolds(reservationId);
        return stripe.createIntent({
          accountId: ACCOUNT,
          customerId: "cus_stripe",
          paymentMethodId: "pm_card",
          amountMinor: 5000,
          currency: "EUR",
          status: "requires_capture",
          attemptId: attempt.id,
          reservationId,
        });
      };
      const forCapture = await madeOf(captured);
      const forRelease = await madeOf(released);
      for (const [reservationId, intent] of [
        [captured, forCapture],
        [released, forRelease],
      ] as const) {
        assert.deepEqual(await resolve(reservationId, stripe), {
          ok: true,
          outcome: "closed",
          paymentIntentId: null,
        });
        // Stripe's event about it arrives: it is the reservation's deposit.
        assert.equal(await settle(reservationId, stripe, intent.id), "authorized");
      }

      // Part of it is captured: Stripe and Louez agree on what was taken.
      const capture = await hold.captureDepositHold(
        { ...settlement(captured), amount: "20", reason: "Scratched frame" },
        depsOf(stripe),
      );
      assert.equal(capture.ok, true);
      assert.equal(stripe.intentOf(ACCOUNT, forCapture.id).capturedMinor, 2000);
      assert.deepEqual(await readCaptures(captured), [
        { paymentIntentId: forCapture.id, amount: "20.00", status: "completed" },
      ]);
      assert.deepEqual(await holdStates(captured), [["completed", forCapture.id]]);
      assert.equal((await readDeposit(captured))?.status, "captured");

      assert.deepEqual(await hold.releaseDepositHold(settlement(released), depsOf(stripe)), {
        ok: true,
        amount: 50,
      });
      assert.deepEqual(stripe.released, [forRelease.id]);
      assert.deepEqual(await holdStates(released), [["cancelled", forRelease.id]]);
      assert.equal((await readDeposit(released))?.status, "released");
    });

    /**
     * Stripe authorizes the attempt and the answer is lost; the authorization is then
     * altered at Stripe, and the request's lookup cannot be made: the attempt waits.
     */
    async function alteredAttempt(stripe: FakeDepositStripe, alter: (intent: FakeIntent) => void) {
      const reservationId = await createReservation();
      stripe.next.push(async (asked, key) => {
        const answer = await stripe.lostAnswer(asked, key);
        const made = stripe.intents.at(-1);
        assert.ok(made);
        alter(made);
        return answer;
      });
      const blind: DepositCaptureDeps = {
        ...depsOf(stripe),
        stripe: {
          ...stripe.port,
          listCustomerIntents: async () => {
            throw new Error("Stripe is down");
          },
        },
      };
      assert.deepEqual(
        await hold.authorizeDepositHold(
          {
            reservationId,
            storeId: STORE,
            stripeAccountId: ACCOUNT,
            storeSettings: { currency: "EUR" },
            actorUserId: null,
          },
          blind,
        ),
        { ok: false, error: "errors.stripe.authorizationUnconfirmed" },
      );
      const intent = stripe.intents.at(-1);
      assert.ok(intent);
      return { reservationId, intent };
    }

    const unmatchedLines = async (reservationId: string) => {
      const a = louezDb.reservationActivity;
      const lines = await louezDb.db
        .select({ type: a.activityType, userId: a.userId, metadata: a.metadata })
        .from(a)
        .where(eq(a.reservationId, reservationId));
      return lines
        .filter((line) => line.metadata?.kind === "deposit_unmatched")
        .map((line) => [
          line.type,
          line.userId,
          line.metadata?.unmatchedPaymentIntentId,
          line.metadata?.refusal,
        ]);
    };

    for (const [altered, alter, reason, unmatchedFacts] of [
      [
        "its amount",
        (intent: FakeIntent) => (intent.amountMinor = 6000),
        "facts_mismatch",
        ["amount"],
      ],
      [
        "its reservation metadata removed",
        (intent: FakeIntent) => (intent.reservationId = null),
        "other_reservation",
        [],
      ],
    ] as const) {
      test(`an authorization found for the attempt but altered at Stripe (${altered}) is never taken for absent: the store releases it there, then closes the request`, async () => {
        const stripe = stripeWithCard();
        const { reservationId, intent } = await alteredAttempt(stripe, alter);
        const needsStripe = {
          ok: false,
          error: "attempt_needs_stripe",
          paymentIntentId: intent.id,
          status: "requires_capture",
          reason,
          unmatchedFacts,
        };

        // Found, and Stripe holds funds on it: the attempt is not closed.
        assert.deepEqual(await resolve(reservationId, stripe), needsStripe);
        assert.deepEqual(await holdStates(reservationId), [["pending", null]]);
        assert.deepEqual(await unmatchedLines(reservationId), [
          ["payment_updated", STORE_USER, intent.id, reason],
        ]);
        // A new request is refused and authorizes nothing: Stripe holds one authorization.
        assert.deepEqual(await request(reservationId, stripe), {
          ok: false,
          error: "errors.depositAttempt.needsStripe",
        });
        assert.deepEqual(
          stripe.intents.map((made) => made.id),
          [intent.id],
        );
        assert.deepEqual(
          stripe.held().map((made) => made.id),
          [intent.id],
        );
        // Asked again, the same answer, and one line for the PaymentIntent.
        assert.deepEqual(await resolve(reservationId, stripe), needsStripe);
        assert.equal((await unmatchedLines(reservationId)).length, 1);

        // The store cancels it in Stripe, then closes the request again.
        stripe.cancel(ACCOUNT, intent.id);
        assert.deepEqual(await resolve(reservationId, stripe), {
          ok: true,
          outcome: "closed",
          paymentIntentId: null,
        });
        assert.deepEqual(await holdStates(reservationId), [["failed", null]]);
        const a = louezDb.reservationActivity;
        const [closing] = await louezDb.db
          .select({ userId: a.userId, metadata: a.metadata })
          .from(a)
          .where(and(eq(a.reservationId, reservationId), eq(a.activityType, "deposit_failed")));
        assert.equal(closing?.userId, STORE_USER);
        assert.equal(closing?.metadata?.unmatchedPaymentIntentId, intent.id);

        // A new hold can be asked: Stripe ends with exactly that one.
        const next = await request(reservationId, stripe);
        assert.equal(next.ok, true);
        assert.deepEqual(
          stripe.held().map((made) => made.id),
          [next.ok && next.paymentIntentId],
        );
      });
    }

    test("the automatic closure, a day after the last request, does not close an attempt whose authorization was found altered", async () => {
      const stripe = stripeWithCard();
      const { reservationId, intent } = await alteredAttempt(stripe, (made) => {
        made.amountMinor = 6000;
      });
      // Past the key's life: the request only looks the attempt up, and a complete
      // listing without it would close it.
      await ageAttempt(reservationId, 2 * DAY);

      assert.deepEqual(await request(reservationId, stripe), {
        ok: false,
        error: "errors.depositAttempt.needsStripe",
      });
      assert.equal(stripe.calls.length, 1);
      assert.deepEqual(await holdStates(reservationId), [["pending", null]]);
      assert.deepEqual(
        stripe.held().map((made) => made.id),
        [intent.id],
      );
    });

    describe("an authorization found altered blocks the closing of its attempt as absent until Stripe shows it holds nothing", () => {
      const unavailable = async (): Promise<never> => {
        throw new Error("Stripe is down");
      };
      const withStripe = (
        stripe: FakeDepositStripe,
        calls: Partial<DepositHoldStripe>,
      ): DepositCaptureDeps => ({ ...depsOf(stripe), stripe: { ...stripe.port, ...calls } });
      const resolveWith = (reservationId: string, deps: DepositCaptureDeps) =>
        hold.resolveUnconfirmedAttempt(
          { reservationId, storeId: STORE, actorUserId: STORE_USER },
          deps,
        );
      const requestWith = (reservationId: string, deps: DepositCaptureDeps) =>
        hold.authorizeDepositHold(
          {
            reservationId,
            storeId: STORE,
            stripeAccountId: ACCOUNT,
            storeSettings: { currency: "EUR" },
            actorUserId: null,
          },
          deps,
        );

      /** An attempt whose authorization Stripe holds altered, found once by the store's closing. */
      async function foundAltered(stripe: FakeDepositStripe) {
        const { reservationId, intent } = await alteredAttempt(stripe, (made) => {
          made.amountMinor = 6000;
        });
        const needsStripe = {
          ok: false,
          error: "attempt_needs_stripe",
          paymentIntentId: intent.id,
          status: "requires_capture",
          reason: "facts_mismatch",
          unmatchedFacts: ["amount"],
        };
        assert.deepEqual(await resolve(reservationId, stripe), needsStripe);
        return { reservationId, intent, needsStripe };
      }

      /** The attempt is still open, a new request makes nothing, and Stripe holds the altered authorization alone. */
      async function stillBlocked(
        reservationId: string,
        stripe: FakeDepositStripe,
        intent: FakeIntent,
      ) {
        assert.deepEqual(await holdStates(reservationId), [["pending", null]]);
        assert.deepEqual(await request(reservationId, stripe), {
          ok: false,
          error: "errors.depositAttempt.needsStripe",
        });
        assert.deepEqual(
          stripe.intents.map((made) => made.id),
          [intent.id],
        );
        assert.deepEqual(
          stripe.held().map((made) => made.id),
          [intent.id],
        );
      }

      for (const [lookup, listCustomerIntents] of [
        ["fails", unavailable],
        [
          "ends on an empty page that says more follow",
          async () => ({ intents: [], hasMore: true }),
        ],
      ] as const) {
        test(`a closing whose lookup ${lookup} leaves the attempt open`, async () => {
          const stripe = stripeWithCard();
          const { reservationId, intent, needsStripe } = await foundAltered(stripe);

          assert.deepEqual(
            await resolveWith(reservationId, withStripe(stripe, { listCustomerIntents })),
            needsStripe,
          );
          await stillBlocked(reservationId, stripe, intent);
        });
      }

      test("a request Stripe refuses, whose complete listing no longer shows the altered authorization, leaves the attempt open", async () => {
        const stripe = stripeWithCard();
        const { reservationId, intent } = await foundAltered(stripe);
        // Moved to another customer at Stripe: the listing no longer returns it.
        intent.customerId = "cus_someone_else";
        stripe.next.push(async () => ({
          kind: "refused",
          paymentIntentId: null,
          message: "Your card was declined.",
        }));

        assert.deepEqual(await request(reservationId, stripe), {
          ok: false,
          error: "errors.depositAttempt.needsStripe",
        });
        assert.equal((await readDeposit(reservationId))?.status, "card_saved");
        await stillBlocked(reservationId, stripe, intent);
      });

      test("the automatic closure, a day after the last request, leaves the attempt open when its listing no longer shows the altered authorization", async () => {
        const stripe = stripeWithCard();
        const { reservationId, intent } = await foundAltered(stripe);
        intent.customerId = "cus_someone_else";
        // Past the key's life: a request only looks the attempt up.
        await ageAttempt(reservationId, 2 * DAY);

        // A lookup that fails proves nothing.
        assert.deepEqual(
          await requestWith(
            reservationId,
            withStripe(stripe, { listCustomerIntents: unavailable }),
          ),
          { ok: false, error: "errors.stripe.authorizationUnconfirmed" },
        );
        // A complete listing without it would close the attempt, were it not found before.
        await stillBlocked(reservationId, stripe, intent);
        assert.equal(stripe.calls.length, 1);
      });

      test("a closing that cannot read the altered authorization again leaves the attempt open", async () => {
        const stripe = stripeWithCard();
        const { reservationId, intent, needsStripe } = await foundAltered(stripe);

        assert.deepEqual(
          await resolveWith(
            reservationId,
            withStripe(stripe, { listCustomerIntents: unavailable, readIntent: unavailable }),
          ),
          needsStripe,
        );
        await stillBlocked(reservationId, stripe, intent);
      });

      test("once the altered authorization reads cancelled, the attempt closes, and it weighs nothing on the next attempt", async () => {
        const stripe = stripeWithCard();
        const { reservationId, intent } = await foundAltered(stripe);
        stripe.cancel(ACCOUNT, intent.id);
        const closed = { ok: true, outcome: "closed", paymentIntentId: null };

        assert.deepEqual(
          await resolveWith(
            reservationId,
            withStripe(stripe, { listCustomerIntents: unavailable }),
          ),
          closed,
        );
        assert.deepEqual(await holdStates(reservationId), [["failed", null]]);
        const a = louezDb.reservationActivity;
        const lines = await louezDb.db
          .select({ userId: a.userId, metadata: a.metadata })
          .from(a)
          .where(and(eq(a.reservationId, reservationId), eq(a.activityType, "payment_updated")));
        assert.deepEqual(
          lines
            .filter((line) => line.metadata?.kind === "deposit_unmatched_empty")
            .map((line) => [
              line.userId,
              line.metadata?.unmatchedPaymentIntentId,
              line.metadata?.status,
            ]),
          [[STORE_USER, intent.id, "canceled"]],
        );

        // The next attempt goes unconfirmed, and the store closes it while Stripe can be
        // neither listed nor read: the first attempt's authorization is not asked about.
        stripe.next.push(stripe.neverArrives);
        assert.deepEqual(await request(reservationId, stripe), {
          ok: false,
          error: "errors.stripe.authorizationUnconfirmed",
        });
        assert.deepEqual(
          await resolveWith(
            reservationId,
            withStripe(stripe, { listCustomerIntents: unavailable, readIntent: unavailable }),
          ),
          closed,
        );

        // A new hold is taken, and Stripe holds it alone.
        const next = await request(reservationId, stripe);
        assert.equal(next.ok, true);
        assert.deepEqual(
          stripe.held().map((made) => made.id),
          [next.ok && next.paymentIntentId],
        );
      });
    });

    test("an attempt a request is asking Stripe about is left to it", async () => {
      const reservationId = await createReservation();
      const stripe = stripeWithCard();
      stripe.next.push(stripe.neverArrives);
      assert.equal((await request(reservationId, stripe)).ok, false);
      await louezDb.db
        .update(louezDb.payments)
        .set({ claimedUntil: sql`NOW() + INTERVAL 60 SECOND` })
        .where(eq(louezDb.payments.reservationId, reservationId));

      assert.deepEqual(await resolve(reservationId, stripe), {
        ok: false,
        error: "attempt_in_progress",
      });
      assert.deepEqual(await holdStates(reservationId), [["pending", null]]);
    });
  });

  describe("a claim is the request's that made it", () => {
    const STORE_USER = "user_store_owner";

    /** A point a test waits for, then lets the code go on from. */
    function gate() {
      let reach = () => {};
      let release = () => {};
      const reached = new Promise<void>((resolve) => {
        reach = resolve;
      });
      const released = new Promise<void>((resolve) => {
        release = resolve;
      });
      return { reached, reach, released, release };
    }

    /**
     * The fake Stripe, whose listings each wait for the test: `entered(n)` once the
     * n-th listing is waiting, `letGo(n)` to let it answer.
     */
    function stalling(stripe: FakeDepositStripe) {
      const gates: Array<ReturnType<typeof gate>> = [];
      const at = (index: number) => {
        while (gates.length <= index) gates.push(gate());
        return gates[index];
      };
      let reads = 0;
      const port: DepositHoldStripe = {
        ...stripe.port,
        async listCustomerIntents(input) {
          const current = at(reads++);
          current.reach();
          await current.released;
          return stripe.port.listCustomerIntents(input);
        },
      };
      return {
        deps: { ...depsOf(stripe), stripe: port },
        entered: (index: number) => at(index).reached,
        letGo: (index: number) => at(index).release(),
      };
    }

    type Db = DepositCaptureDeps["database"];

    /** The database's clock now, in seconds. */
    const databaseSeconds = async () => {
      const [rows] = (await louezDb.db.$client.query(
        "SELECT UNIX_TIMESTAMP() AS now",
      )) as unknown as [Array<{ now: number | string }>];
      return Math.floor(Number(rows[0].now));
    };

    /**
     * The database, its clock stopped at `clock.seconds` in each transaction run through
     * it: every claim and lease it writes is of that second, and moving `clock.seconds`
     * moves time for the transactions that follow. With `pause`, the first update a
     * transaction makes (the write of a claim) waits for `pause.released`, after
     * `pause.reach()`: the transaction has locked and read, and not written.
     */
    const frozenAt = (clock: { seconds: number }, pause?: ReturnType<typeof gate>): Db => {
      let paused = false;
      const pausing = (tx: object) =>
        new Proxy(tx, {
          get(target, key) {
            const value = Reflect.get(target, key, target);
            if (key !== "update" || !pause || paused) return value;
            type UpdateBuilder = {
              set(values: unknown): { where(condition: unknown): PromiseLike<unknown> };
            };
            return (table: unknown) => {
              const builder: UpdateBuilder = Reflect.apply(value, target, [table]);
              return {
                set: (values: unknown) => ({
                  where: (condition: unknown) => {
                    paused = true;
                    const query = builder.set(values).where(condition);
                    pause.reach();
                    return pause.released.then(() => query);
                  },
                }),
              };
            };
          },
        });
      return new Proxy(louezDb.db, {
        get(target, key) {
          if (key !== "transaction") return Reflect.get(target, key, target);
          return (callback: (tx: unknown) => Promise<unknown>) =>
            target.transaction(async (tx) => {
              await tx.execute(sql.raw(`SET timestamp = ${clock.seconds}`));
              try {
                return await callback(pausing(tx));
              } finally {
                await tx.execute(sql.raw("SET timestamp = DEFAULT"));
              }
            });
        },
      });
    };

    const resolveWith = (reservationId: string, deps: DepositCaptureDeps) =>
      hold.resolveUnconfirmedAttempt(
        { reservationId, storeId: STORE, actorUserId: STORE_USER },
        deps,
      );

    /** An attempt whose request never reached Stripe, with the customer it stored. */
    async function unansweredAttempt(stripe: FakeDepositStripe) {
      const reservationId = await createReservation();
      stripe.next.push(stripe.neverArrives);
      assert.equal((await request(reservationId, stripe)).ok, false);
      return reservationId;
    }

    /** Two PaymentIntents of the card's customer, for other reservations. */
    const otherIntentsOfCustomer = (stripe: FakeDepositStripe) => {
      for (const reservationId of ["res_other_1", "res_other_2"]) {
        stripe.createIntent({
          accountId: ACCOUNT,
          customerId: "cus_stripe",
          paymentMethodId: "pm_card",
          amountMinor: 1000,
          currency: "EUR",
          status: "canceled",
          attemptId: null,
          reservationId,
        });
      }
    };

    /** What Stripe made of the reservation's attempt, which a lookup finds. */
    async function madeOfAttempt(stripe: FakeDepositStripe, reservationId: string) {
      const [attempt] = await readHolds(reservationId);
      return stripe.createIntent({
        accountId: ACCOUNT,
        customerId: "cus_stripe",
        paymentMethodId: "pm_card",
        amountMinor: 5000,
        currency: "EUR",
        status: "requires_capture",
        attemptId: attempt.id,
        reservationId,
      });
    }

    /** Sets the attempt's lease, on the clock of `database`. */
    const setLease = (
      reservationId: string,
      until: ReturnType<typeof sql>,
      database: Db = louezDb.db,
    ) =>
      database.transaction(async (tx) => {
        await tx
          .update(louezDb.payments)
          .set({ claimedUntil: until })
          .where(eq(louezDb.payments.reservationId, reservationId));
      });

    /** The claim's lease runs out while its request still waits for Stripe. */
    const expireClaim = (reservationId: string, database?: Db) =>
      setLease(reservationId, sql`NOW() - INTERVAL 1 SECOND`, database);

    const readClaim = async (reservationId: string) => {
      const p = louezDb.payments;
      const [row] = await louezDb.db
        .select({
          token: p.claimToken,
          until: sql<number | null>`UNIX_TIMESTAMP(${p.claimedUntil})`,
          secondsLeft: sql<number | null>`TIMESTAMPDIFF(SECOND, NOW(), ${p.claimedUntil})`,
        })
        .from(p)
        .where(and(eq(p.reservationId, reservationId), eq(p.type, "deposit_hold")));
      const number = (value: number | string | null | undefined) =>
        value === null || value === undefined ? null : Number(value);
      return {
        token: row?.token ?? null,
        until: number(row?.until),
        secondsLeft: number(row?.secondsLeft),
      };
    };

    test("a request whose lease ran out gives back nothing it no longer holds: no third request calls Stripe", async () => {
      const stripe = stripeWithCard();
      const reservationId = await unansweredAttempt(stripe);
      const slow = stalling(stripe);

      const first = resolveWith(reservationId, slow.deps);
      await slow.entered(0);
      await expireClaim(reservationId);
      const second = resolveWith(reservationId, slow.deps);
      await slow.entered(1);
      const secondClaim = await readClaim(reservationId);
      assert.ok(secondClaim.token !== null);

      // The first ends, with Stripe's answer, after the second took the attempt over.
      slow.letGo(0);
      assert.deepEqual(await first, { ok: false, error: "attempt_in_progress" });
      assert.equal((await readClaim(reservationId)).token, secondClaim.token);

      // A third request finds the attempt claimed, and calls nobody.
      const calls = stripe.calls.length;
      assert.deepEqual(await request(reservationId, stripe), {
        ok: false,
        error: "errors.stripe.authorizationInProgress",
      });
      assert.equal(stripe.calls.length, calls);

      slow.letGo(1);
      assert.deepEqual(await second, { ok: true, outcome: "closed", paymentIntentId: null });
      assert.equal((await readClaim(reservationId)).token, null);
    });

    test("a request that lost its claim closes nothing, and asks Stripe no more", async () => {
      const stripe = stripeWithCard({ pageSize: 1 });
      const reservationId = await unansweredAttempt(stripe);
      // Two older PaymentIntents of the customer: the lookup has pages to read.
      otherIntentsOfCustomer(stripe);
      stripe.pagesRead.length = 0;
      const slow = stalling(stripe);

      const first = resolveWith(reservationId, slow.deps);
      await slow.entered(0);
      await expireClaim(reservationId);
      const second = resolveWith(reservationId, slow.deps);
      await slow.entered(1);

      slow.letGo(0);
      assert.deepEqual(await first, { ok: false, error: "attempt_in_progress" });
      // Its first page only: the next was not asked for once the claim was lost.
      assert.equal(stripe.pagesRead.length, 1);
      assert.deepEqual(await holdStates(reservationId), [["pending", null]]);
      assert.deepEqual(await readActivity(reservationId), []);

      for (const page of [1, 2, 3]) slow.letGo(page);
      assert.deepEqual(await second, { ok: true, outcome: "closed", paymentIntentId: null });
    });

    test("a request that lost its claim records nothing of what Stripe told it; the claim's owner does", async () => {
      const stripe = stripeWithCard();
      const reservationId = await unansweredAttempt(stripe);
      const own = await madeOfAttempt(stripe, reservationId);
      const slow = stalling(stripe);

      const first = resolveWith(reservationId, slow.deps);
      await slow.entered(0);
      await expireClaim(reservationId);
      const second = resolveWith(reservationId, slow.deps);
      await slow.entered(1);

      // The first reads the attempt's PaymentIntent, after it lost the claim.
      slow.letGo(0);
      assert.deepEqual(await first, { ok: false, error: "attempt_in_progress" });
      assert.deepEqual(await holdStates(reservationId), [["pending", null]]);
      assert.equal((await readDeposit(reservationId))?.status, "card_saved");
      assert.deepEqual(await readActivity(reservationId), []);

      slow.letGo(1);
      assert.deepEqual(await second, { ok: true, outcome: "authorized", paymentIntentId: own.id });
      assert.deepEqual(await holdStates(reservationId), [["authorized", own.id]]);
    });

    test("the claim is renewed before each call to Stripe, under the same token: a long lookup keeps it", async () => {
      const stripe = stripeWithCard({ pageSize: 1 });
      const reservationId = await unansweredAttempt(stripe);
      otherIntentsOfCustomer(stripe);
      const slow = stalling(stripe);

      const declared = resolveWith(reservationId, slow.deps);
      await slow.entered(0);
      // The lease nearly ran out while Stripe answered the first page.
      await setLease(reservationId, sql`NOW() + INTERVAL 1 SECOND`);
      const before = await readClaim(reservationId);
      assert.ok(before.secondsLeft !== null && before.secondsLeft <= 1);
      slow.letGo(0);
      await slow.entered(1);
      const renewed = await readClaim(reservationId);
      assert.equal(renewed.token, before.token);
      assert.ok(renewed.secondsLeft !== null && renewed.secondsLeft > 60, `${renewed.secondsLeft}`);

      for (const page of [1, 2, 3]) slow.letGo(page);
      assert.deepEqual(await declared, { ok: true, outcome: "closed", paymentIntentId: null });
    });

    test("two claims taken in the same second have different tokens", async () => {
      const stripe = stripeWithCard();
      const reservationId = await unansweredAttempt(stripe);
      const slow = stalling(stripe);
      const sameSecond = { ...slow.deps, database: frozenAt({ seconds: await databaseSeconds() }) };

      const first = resolveWith(reservationId, sameSecond);
      await slow.entered(0);
      const firstClaim = await readClaim(reservationId);
      await expireClaim(reservationId, sameSecond.database);
      const second = resolveWith(reservationId, sameSecond);
      await slow.entered(1);
      const secondClaim = await readClaim(reservationId);
      assert.equal(secondClaim.until, firstClaim.until);

      // The first is told apart from the second: it closes nothing.
      slow.letGo(0);
      assert.deepEqual(await first, { ok: false, error: "attempt_in_progress" });
      slow.letGo(1);
      assert.deepEqual(await second, { ok: true, outcome: "closed", paymentIntentId: null });
      assert.ok(firstClaim.token !== null && secondClaim.token !== null);
      assert.notEqual(secondClaim.token, firstClaim.token);
    });

    test("a lease renewed while another request takes the attempt over: the request that took it keeps it, and no second authorization is made", async () => {
      const stripe = stripeWithCard();
      const reservationId = await unansweredAttempt(stripe);
      // What Stripe made of the attempt after all: a lookup finds it.
      const original = await madeOfAttempt(stripe, reservationId);
      // The database's clock, as both requests read it.
      const clock = { seconds: await databaseSeconds() };

      // A reads a first page of its lookup, with more to come, while its lease runs out;
      // the next page cannot be read.
      const aPage = gate();
      let aPages = 0;
      const aStripe: DepositHoldStripe = {
        ...stripe.port,
        async listCustomerIntents() {
          if (++aPages > 1) throw new Error("lookup unavailable");
          aPage.reach();
          await aPage.released;
          const other = {
            ...stripe.toIntent(original),
            paymentIntentId: "pi_other",
            attemptId: null,
          };
          return { intents: [other], hasMore: true };
        },
      };
      const a = resolveWith(reservationId, {
        ...depsOf(stripe),
        database: frozenAt(clock),
        stripe: aStripe,
      });
      await aPage.reached;
      // A's lease runs out: from now on, the two requests act in the same second.
      clock.seconds += hold.DEPOSIT_HOLD_CLAIM_SECONDS + 1;

      // B locks the reservation, reads the lease that ran out, and stops before it
      // writes its claim; then it reads the attempt's PaymentIntent, slowly.
      const bClaim = gate();
      const bLookup = gate();
      const b = resolveWith(reservationId, {
        ...depsOf(stripe),
        database: frozenAt(clock, bClaim),
        stripe: {
          ...stripe.port,
          async listCustomerIntents(input) {
            bLookup.reach();
            await bLookup.released;
            return stripe.port.listCustomerIntents(input);
          },
        },
      });
      await bClaim.reached;

      // A goes on and renews its lease: it waits for the reservation's lock, which B holds.
      aPage.release();
      const watcher = await database.connect();
      try {
        await waitForLockWaits(watcher, database.name, 1);
      } finally {
        await watcher.end();
      }
      bClaim.release();
      await bLookup.reached;
      const bToken = (await readClaim(reservationId)).token;

      // A lost its claim: it closes nothing, settles nothing, and asks Stripe no more.
      assert.deepEqual(await a, { ok: false, error: "attempt_in_progress" });
      assert.equal(aPages, 1);
      assert.deepEqual(await holdStates(reservationId), [["pending", null]]);
      assert.deepEqual(await readActivity(reservationId), []);
      assert.ok(bToken !== null);
      assert.equal((await readClaim(reservationId)).token, bToken);

      // A third request finds the attempt B holds: no new authorization.
      const calls = stripe.calls.length;
      assert.deepEqual(await request(reservationId, stripe), {
        ok: false,
        error: "errors.stripe.authorizationInProgress",
      });
      assert.equal(stripe.calls.length, calls);

      bLookup.release();
      assert.deepEqual(await b, { ok: true, outcome: "authorized", paymentIntentId: original.id });
      assert.deepEqual(
        stripe.held().map((intent) => intent.id),
        [original.id],
      );
      assert.deepEqual(await holdStates(reservationId), [["authorized", original.id]]);
    });

    test("a renewal racing a takeover: the renewal waits for the reservation's lock, and one of them holds the attempt", async () => {
      const stripe = stripeWithCard({ pageSize: 1 });
      const reservationId = await unansweredAttempt(stripe);
      otherIntentsOfCustomer(stripe);
      const clock = { seconds: await databaseSeconds() };

      // A waits on its first page while its lease runs out; its next pages wait for B to
      // have read Stripe, or to have ended.
      const aFirstPage = gate();
      const bMoved = gate();
      let aPages = 0;
      const renewing = resolveWith(reservationId, {
        ...depsOf(stripe),
        database: frozenAt(clock),
        stripe: {
          ...stripe.port,
          async listCustomerIntents(input) {
            if (++aPages === 1) {
              aFirstPage.reach();
              await aFirstPage.released;
            } else {
              await bMoved.reached;
            }
            return stripe.port.listCustomerIntents(input);
          },
        },
      });
      await aFirstPage.reached;
      // The renewal and the takeover come in the same second.
      clock.seconds += hold.DEPOSIT_HOLD_CLAIM_SECONDS + 1;
      const bDeps = {
        ...depsOf(stripe),
        database: frozenAt(clock),
        stripe: {
          ...stripe.port,
          async listCustomerIntents(
            input: Parameters<DepositHoldStripe["listCustomerIntents"]>[0],
          ) {
            bMoved.reach();
            return stripe.port.listCustomerIntents(input);
          },
        },
      };

      // Both wait for the reservation's lock: A's renewal, and B's claim.
      const results = await raceOnLockedRow(
        database,
        { table: "reservations", id: reservationId },
        [
          async () => {
            aFirstPage.release();
            return renewing;
          },
          () => resolveWith(reservationId, bDeps).finally(() => bMoved.reach()),
        ],
      );

      assert.deepEqual(
        results.map((result) => (result.ok ? result.outcome : result.error)).sort(),
        ["attempt_in_progress", "closed"],
      );
      assert.deepEqual(await holdStates(reservationId), [["failed", null]]);
      assert.deepEqual(await readActivity(reservationId), ["deposit_failed"]);
      assert.equal((await readClaim(reservationId)).token, null);
    });
  });

  describe("a lookup that could not finish proves nothing", () => {
    /** Older PaymentIntents of the card's customer, for other reservations. */
    const otherIntents = (stripe: FakeDepositStripe, count: number) => {
      for (let index = 0; index < count; index++) {
        stripe.createIntent({
          accountId: ACCOUNT,
          customerId: "cus_stripe",
          paymentMethodId: "pm_card",
          amountMinor: 1000,
          currency: "EUR",
          status: "canceled",
          attemptId: null,
          reservationId: `res_other_${index}`,
        });
      }
    };

    test("the attempt's PaymentIntent is found on a later page", async () => {
      const reservationId = await createReservation();
      const stripe = stripeWithCard({ pageSize: 2 });
      stripe.next.push(stripe.stillRunning);
      assert.equal((await request(reservationId, stripe)).ok, false);
      stripe.finishRunning();
      // Newest first: the attempt's PaymentIntent is on the third page.
      otherIntents(stripe, 4);
      stripe.pagesRead.length = 0;

      await ageAttempt(reservationId, 30 * HOUR);
      const second = await request(reservationId, stripe);

      assert.equal(stripe.pagesRead.length, 3);
      assert.equal(second.ok && second.paymentIntentId, stripe.held()[0].id);
      assert.equal(stripe.calls.length, 1);
    });

    test("past its bound, the lookup gives up: the attempt is kept, whatever its age, until Stripe shows its hold", async () => {
      const reservationId = await createReservation();
      const stripe = stripeWithCard({ pageSize: 1 });
      // A network that keeps an authorization a month.
      stripe.setAuthorizationDays(30);
      stripe.next.push(stripe.stillRunning);
      assert.equal((await request(reservationId, stripe)).ok, false);
      stripe.finishRunning();
      const [live] = stripe.held();
      otherIntents(stripe, ATTEMPT_LOOKUP_MAX_PAGES);
      stripe.pagesRead.length = 0;

      await ageAttempt(reservationId, 30 * HOUR);
      const second = await request(reservationId, stripe);

      assert.equal(stripe.pagesRead.length, ATTEMPT_LOOKUP_MAX_PAGES);
      assert.deepEqual(second, { ok: false, error: "errors.stripe.authorizationUnconfirmed" });
      assert.equal(stripe.calls.length, 1);
      assert.deepEqual(stripe.held(), [live]);
      assert.deepEqual(await holdStates(reservationId), [["pending", null]]);

      // Nine days, then three weeks: Stripe still holds the card, and no age makes
      // Louez decide it does not. No second authorization is asked for.
      for (const older of [9 * DAY, 12 * DAY]) {
        await ageAttempt(reservationId, older);
        assert.deepEqual(await request(reservationId, stripe), {
          ok: false,
          error: "errors.stripe.authorizationUnconfirmed",
        });
      }
      assert.equal(stripe.calls.length, 1);
      assert.deepEqual(stripe.held(), [live]);
      assert.deepEqual(await holdStates(reservationId), [["pending", null]]);
      assert.equal((await readDeposit(reservationId))?.status, "card_saved");

      // An event about the hold settles the attempt, however late.
      assert.equal(await settle(reservationId, stripe, live.id), "authorized");
      assert.deepEqual(await holdStates(reservationId), [["authorized", live.id]]);
      assert.deepEqual(stripe.held(), [live]);
    });
  });

  describe("the database's clock dates an attempt, and no date bounds its lookup", () => {
    test("a server whose clock runs an hour ahead neither misdates the attempt nor loses its hold", async () => {
      const reservationId = await createReservation();
      const stripe = stripeWithCard();
      // Stripe's clock is right; this server's is an hour ahead.
      const rightNow = Date.now();
      stripe.setClock(() => new Date(rightNow));
      stripe.next.push(stripe.serverError("now"));

      mock.timers.enable({ apis: ["Date"], now: rightNow + HOUR });
      let first: Awaited<ReturnType<typeof request>>;
      try {
        first = await request(reservationId, stripe);
      } finally {
        mock.timers.reset();
      }
      // A server with a right clock retries, as the store would.
      if (!first.ok) await request(reservationId, stripe);

      // The hold Stripe made an hour "before" the attempt is the attempt's: no second
      // one was asked for.
      assert.equal(stripe.held().length, 1);
      assert.deepEqual(await holdStates(reservationId), [["authorized", stripe.held()[0].id]]);
      const [dated] = await louezDb.db
        .select({
          inTheFuture: sql<number>`${louezDb.payments.createdAt} > NOW() + INTERVAL 1 MINUTE`,
        })
        .from(louezDb.payments)
        .where(eq(louezDb.payments.reservationId, reservationId));
      assert.equal(Number(dated.inTheFuture), 0);
    });

    test("a claim made by a server whose clock runs ahead ends when the database says so", async () => {
      const reservationId = await createReservation();
      const stripe = stripeWithCard();
      stripe.next.push(stripe.neverArrives);

      mock.timers.enable({ apis: ["Date"], now: Date.now() + HOUR });
      try {
        assert.equal((await request(reservationId, stripe)).ok, false);
      } finally {
        mock.timers.reset();
      }
      // The request gave its attempt back: a server with a right clock takes it at once.
      const second = await request(reservationId, stripe);

      assert.equal(second.ok, true);
      assert.equal(stripe.calls.length, 2);
      assert.equal(stripe.calls[1].key, stripe.calls[0].key);
    });
  });

  describe("the deadline of a hold is the one Stripe states", () => {
    async function readDeadlines(reservationId: string) {
      const [reservation] = await louezDb.db
        .select({ expiresAt: louezDb.reservations.depositAuthorizationExpiresAt })
        .from(louezDb.reservations)
        .where(eq(louezDb.reservations.id, reservationId));
      const [row] = await louezDb.db
        .select({ expiresAt: louezDb.payments.authorizationExpiresAt })
        .from(louezDb.payments)
        .where(eq(louezDb.payments.reservationId, reservationId));
      return [reservation.expiresAt, row.expiresAt];
    }

    test("a hold recovered days later keeps Stripe's deadline, not seven days from now", async () => {
      const reservationId = await createReservation();
      const stripe = stripeWithCard();
      // Stripe authorized three days ago; Louez never heard of it.
      const authorizedAt = new Date(Date.now() - 3 * DAY);
      stripe.setClock(() => authorizedAt);
      stripe.next.push(stripe.stillRunning);
      assert.equal((await request(reservationId, stripe)).ok, false);
      stripe.finishRunning();
      await ageAttempt(reservationId, 3 * DAY);

      const recovered = await request(reservationId, stripe);

      assert.equal(recovered.ok, true);
      const deadline = authorizedAt.getTime() + 7 * DAY;
      assert.equal(stripe.held()[0].captureBefore?.getTime(), deadline);
      // MySQL keeps the second.
      for (const stored of await readDeadlines(reservationId)) {
        assert.ok(stored);
        assert.ok(Math.abs(stored.getTime() - deadline) <= 1_000);
      }
    });

    test("a network that keeps an authorization a month: Louez does not say it lapsed after a week", async () => {
      const reservationId = await createReservation();
      const stripe = stripeWithCard();
      stripe.setAuthorizationDays(30);
      const before = Date.now();

      assert.equal((await request(reservationId, stripe)).ok, true);

      for (const stored of await readDeadlines(reservationId)) {
        assert.ok(stored);
        assert.ok(stored.getTime() >= before + 30 * DAY - 2_000);
      }
    });

    test("where Stripe states no deadline, Louez records none and makes none up", async () => {
      const stripe = stripeWithCard();
      stripe.setAuthorizationDays(null);
      const stores = await createReservation();
      const customers = await createReservation({ depositStatus: "pending" });
      // A reservation whose earlier hold had a deadline keeps none of it.
      await setReservation(customers, {
        depositAuthorizationExpiresAt: new Date("2026-01-01T00:00:00.000Z"),
      });

      assert.equal((await request(stores, stripe)).ok, true);
      assert.equal((await customerAuthorizes(customers, stripe)).outcome, "authorized");

      assert.deepEqual(await readDeadlines(stores), [null, null]);
      assert.deepEqual(await readDeadlines(customers), [null, null]);
      assert.equal((await readDeposit(stores))?.status, "authorized");
      assert.equal(stripe.held().length, 2);
    });
  });

  describe("a capture and a release each act on the PaymentIntent they name", () => {
    test("a capture completes the hold and records the charge once, however often Stripe tells of it", async () => {
      const reservationId = await createReservation();
      const stripe = stripeWithCard();
      assert.equal((await request(reservationId, stripe)).ok, true);
      const [intent] = stripe.held();

      const result = await hold.captureDepositHold(
        { ...settlement(reservationId), amount: "30", reason: "broken wheel" },
        depsOf(stripe),
      );
      // Stripe tells the Connect webhook of the same capture, three times: no second
      // row, and no second line on the reservation's activity.
      const again = [];
      for (let delivery = 0; delivery < 3; delivery++) {
        again.push(
          await holdWrites.settleDepositIntent(louezDb.db, {
            reservationId,
            accountId: ACCOUNT,
            intent: stripe.toIntent(intent),
            actorUserId: null,
          }),
        );
      }

      assert.equal(result.ok && result.amountCapturedMinor, 3000);
      for (const settled of again) {
        assert.equal(settled.status === "settled" && settled.outcome, "captured");
        assert.equal(
          settled.status === "settled" && settled.capturePaymentId,
          result.ok && result.capturePaymentId,
        );
      }
      assert.deepEqual(stripe.held(), []);
      assert.equal((await readDeposit(reservationId))?.status, "captured");
      assert.deepEqual(await holdStates(reservationId), [["completed", intent.id]]);
      assert.deepEqual(await readCaptures(reservationId), [
        { paymentIntentId: intent.id, amount: "30.00", status: "completed" },
      ]);
      assert.deepEqual(await readActivity(reservationId), [
        "deposit_authorized",
        "deposit_captured",
      ]);
      // The line is the store's: who captured, how much and why.
      const a = louezDb.reservationActivity;
      const [line] = await louezDb.db
        .select({ description: a.description, metadata: a.metadata })
        .from(a)
        .where(and(eq(a.reservationId, reservationId), eq(a.activityType, "deposit_captured")));
      assert.match(line.description ?? "", /broken wheel/);
      assert.equal(line.metadata?.reason, "broken wheel");
      assert.equal(line.metadata?.amount, 30);
    });

    test("the webhook records a capture before the dashboard does: one row, one line, completed by the store's", async () => {
      const reservationId = await createReservation();
      const stripe = stripeWithCard();
      assert.equal((await request(reservationId, stripe)).ok, true);
      const [intent] = stripe.held();
      // Stripe captured and told the webhook before the dashboard's request came back.
      const first: DepositCaptureDeps = {
        ...depsOf(stripe),
        stripe: {
          ...stripe.port,
          capture: async (accountId, paymentIntentId, amountMinor) => {
            const captured = await stripe.port.capture(accountId, paymentIntentId, amountMinor);
            assert.equal(await settle(reservationId, stripe, intent.id), "captured");
            return captured;
          },
        },
      };

      const result = await hold.captureDepositHold(
        { ...settlement(reservationId), amount: "30", reason: "broken wheel" },
        first,
      );

      assert.equal(result.ok, true);
      assert.equal((await readCaptures(reservationId)).length, 1);
      const a = louezDb.reservationActivity;
      const lines = await louezDb.db
        .select({ description: a.description })
        .from(a)
        .where(and(eq(a.reservationId, reservationId), eq(a.activityType, "deposit_captured")));
      assert.equal(lines.length, 1);
      assert.match(lines[0].description ?? "", /broken wheel/);
    });

    /** What a late return of the reservation charged. */
    const owesLateFee = async (reservationId: string, amount: string) => {
      const at = new Date("2026-03-15T09:00:00.000Z");
      await louezDb.db.insert(louezDb.reservationLateFees).values({
        storeId: STORE,
        reservationId,
        dueAt: at,
        returnedAt: at,
        computedAmount: amount,
        amount,
      });
    };
    const readLateFeePayments = async (reservationId: string) => {
      const p = louezDb.payments;
      return louezDb.db
        .select({ amount: p.amount, method: p.method, source: p.retainedFromPaymentId })
        .from(p)
        .where(and(eq(p.reservationId, reservationId), eq(p.type, "late_fee")));
    };

    /** The late fees the reservation's holds keep for a capture under way. */
    const readReservedLateFee = async (reservationId: string) => {
      const p = louezDb.payments;
      const rows = await louezDb.db
        .select({ reserved: p.lateFeeReserved })
        .from(p)
        .where(and(eq(p.reservationId, reservationId), eq(p.type, "deposit_hold")));
      return rows.map((row) => row.reserved);
    };
    /** What the deposit's follow-up counts, in hundredths. */
    const depositLedgerOf = async (reservationId: string) => {
      const rows = await louezDb.db
        .select(depositReturns.depositLedgerColumns)
        .from(louezDb.payments)
        .where(eq(louezDb.payments.reservationId, reservationId));
      const { retained, remaining } = depositReturns.depositLedger(rows, "EUR");
      return { retained, remaining };
    };
    /** A late fee received in cash, as every way to record one judges it: "ok", or its refusal. */
    const collectByHand = (reservationId: string, amount: string, { record = false } = {}) =>
      louezDb.db.transaction(async (tx) => {
        await tx
          .select({ id: louezDb.reservations.id })
          .from(louezDb.reservations)
          .where(eq(louezDb.reservations.id, reservationId))
          .for("update");
        const verdict = await paymentRecords.judgeLateFeePayment(tx, {
          storeId: STORE,
          reservationId,
          amount,
          currency: "EUR",
          fromDeposit: false,
        });
        if (!verdict.ok) return (verdict.error as { data?: { code?: string } }).data?.code;
        if (record) {
          await tx.insert(louezDb.payments).values({
            id: `cash_${reservationId.slice(-12)}`,
            reservationId,
            amount,
            type: "late_fee",
            method: "cash",
            status: "completed",
            currency: "EUR",
          });
        }
        return "ok";
      });

    test("late fees and damages are one capture and two payments, whoever records it first", async () => {
      for (const webhookFirst of [false, true]) {
        const reservationId = await createReservation();
        await owesLateFee(reservationId, "20.00");
        const stripe = stripeWithCard();
        assert.equal((await request(reservationId, stripe)).ok, true);
        const [intent] = stripe.held();
        const deps: DepositCaptureDeps = {
          ...depsOf(stripe),
          stripe: {
            ...stripe.port,
            capture: async (...args) => {
              const captured = await stripe.port.capture(...args);
              if (webhookFirst) await settle(reservationId, stripe, intent.id);
              return captured;
            },
          },
        };

        const result = await hold.captureDepositHold(
          {
            ...settlement(reservationId),
            amount: "30",
            lateFeeAmount: "20",
            reason: "broken wheel",
          },
          deps,
        );
        // Told again, nothing more is written.
        await settle(reservationId, stripe, intent.id);

        assert.equal(result.ok && result.amountCapturedMinor, 3000);
        assert.deepEqual(await readCaptures(reservationId), [
          { paymentIntentId: intent.id, amount: "30.00", status: "completed" },
        ]);
        assert.deepEqual(await readLateFeePayments(reservationId), [
          { amount: "20.00", method: "other", source: result.ok ? result.capturePaymentId : "" },
        ]);
        // The rest is kept for the damages, though no damage is recorded: nothing to give back.
        assert.deepEqual(await depositLedgerOf(reservationId), { retained: 3000, remaining: 0 });
        assert.deepEqual(await readReservedLateFee(reservationId), [null]);
      }
    });

    const neverAsked = () => Promise.reject(new Error("Stripe was asked for a second capture"));

    test("a session paid while the capture is being prepared, recorded by its webhook first: nothing is captured", async () => {
      const reservationId = await createReservation();
      await owesLateFee(reservationId, "20.00");
      const stripe = stripeWithCard();
      assert.equal((await request(reservationId, stripe)).ok, true);
      const result = await hold.captureDepositHold(
        { ...settlement(reservationId), amount: "30", lateFeeAmount: "20", reason: "wheel" },
        {
          ...depsOf(stripe),
          stripe: { ...stripe.port, capture: neverAsked },
          // The webhook recorded the payment since the late fees were reserved: no
          // session is left to settle.
          settleLateFeeSessions: async () => {
            await louezDb.db.insert(louezDb.payments).values({
              id: `paid_${reservationId.slice(-12)}`,
              reservationId,
              amount: "20.00",
              type: "late_fee",
              method: "stripe",
              status: "completed",
              stripeCheckoutSessionId: `cs_${reservationId}`,
              origin: "payment_request",
              currency: "EUR",
            });
            return "clear";
          },
        },
      );
      assert.deepEqual(result, { ok: false, error: "errors.lateFee.exceedsDue" });
      assert.equal(stripe.held().length, 1, "the hold is whole");
      assert.equal((await readLateFeePayments(reservationId)).length, 1);
      assert.deepEqual(await readReservedLateFee(reservationId), [null]);
    });

    test("a reservation belongs to the attempt that wrote it: one that lapsed gives back, renews and leaves nothing", async () => {
      const reservationId = await createReservation();
      await owesLateFee(reservationId, "20.00");
      const stripe = stripeWithCard();
      assert.equal((await request(reservationId, stripe)).ok, true);
      const [intent] = stripe.held();
      const reserve = async () => {
        const taken = await holdWrites.reserveLateFeeCapture(louezDb.db, {
          reservationId,
          storeId: STORE,
          paymentIntentId: intent.id,
          amount: "20.00",
          total: "30.00",
          seconds: 60,
        });
        assert.ok(taken.status === "reserved", taken.status);
        return taken.claim;
      };
      const first = await reserve();
      await louezDb.db
        .update(louezDb.payments)
        .set({ lateFeeReservedUntil: new Date(Date.now() - 60_000) })
        .where(eq(louezDb.payments.reservationId, reservationId));
      const second = await reserve();

      assert.equal(await holdWrites.confirmLateFeeCapture(louezDb.db, first), "lost");
      await holdWrites.releaseLateFeeCapture(louezDb.db, first);
      await holdWrites.leaveLateFeeCapture(louezDb.db, first);
      assert.deepEqual(await readReservedLateFee(reservationId), ["20.00"]);
      assert.equal(await holdWrites.confirmLateFeeCapture(louezDb.db, second), "confirmed");
      await holdWrites.releaseLateFeeCapture(louezDb.db, second);
      assert.deepEqual(await readReservedLateFee(reservationId), [null]);
    });

    test("while Stripe captures the late fees, no one else collects them", async () => {
      const reservationId = await createReservation();
      await owesLateFee(reservationId, "20.00");
      const stripe = stripeWithCard();
      assert.equal((await request(reservationId, stripe)).ok, true);
      let collected: unknown;
      const input = { ...settlement(reservationId), reason: "wheel" };
      const result = await hold.captureDepositHold(
        { ...input, amount: "30", lateFeeAmount: "20" },
        {
          ...depsOf(stripe),
          stripe: {
            ...stripe.port,
            capture: async (...args) => {
              collected = {
                byHand: await collectByHand(reservationId, "20.00"),
                // For other late fees, another total, the same capture, or damages alone.
                others: await Promise.all(
                  [
                    { amount: "10", lateFeeAmount: "10" },
                    { amount: "20", lateFeeAmount: "20" },
                    { amount: "30", lateFeeAmount: "20" },
                    { amount: "10" },
                  ].map((other) =>
                    hold.captureDepositHold(
                      { ...input, ...other },
                      {
                        ...depsOf(stripe),
                        stripe: { ...stripe.port, capture: neverAsked },
                      },
                    ),
                  ),
                ),
                reserved: await readReservedLateFee(reservationId),
              };
              return stripe.port.capture(...args);
            },
          },
        },
      );
      assert.deepEqual(collected, {
        byHand: "PAYMENT_EXCEEDS_LATE_FEE",
        others: Array.from({ length: 4 }, () => ({
          ok: false,
          error: "errors.lateFee.captureInProgress",
        })),
        reserved: ["20.00"],
      });
      assert.equal(result.ok, true);
      assert.equal((await readLateFeePayments(reservationId)).length, 1);
      assert.equal(await collectByHand(reservationId, "0.01"), "PAYMENT_EXCEEDS_LATE_FEE");
    });

    test("two captures of the late fees and a payment by hand at once: they are collected once", async () => {
      const reservationId = await createReservation();
      await owesLateFee(reservationId, "20.00");
      const stripe = stripeWithCard();
      assert.equal((await request(reservationId, stripe)).ok, true);
      const capture = (amount: string) =>
        hold.captureDepositHold(
          { ...settlement(reservationId), amount, lateFeeAmount: "20", reason: "wheel" },
          depsOf(stripe),
        );
      await Promise.all([
        capture("20"),
        capture("30"),
        collectByHand(reservationId, "20.00", { record: true }),
      ]);
      const paid = await readLateFeePayments(reservationId);
      assert.equal(paid.length, 1, JSON.stringify(paid));
      assert.equal(paid[0]?.amount, "20.00");
    });

    test("a session of their payment link is settled first: paid, or unknown, nothing is captured", async () => {
      const reservationId = await createReservation();
      await owesLateFee(reservationId, "20.00");
      const stripe = stripeWithCard();
      assert.equal((await request(reservationId, stripe)).ok, true);
      for (const [sessions, error] of [
        ["paid", "errors.lateFee.exceedsDue"],
        ["unknown", "errors.stripe.captureFailed"],
      ] as const) {
        let reservedMeanwhile: unknown;
        const result = await hold.captureDepositHold(
          { ...settlement(reservationId), amount: "20", lateFeeAmount: "20", reason: "" },
          {
            ...depsOf(stripe),
            settleLateFeeSessions: async () => {
              reservedMeanwhile = await readReservedLateFee(reservationId);
              return sessions;
            },
          },
        );
        assert.deepEqual(result, { ok: false, error });
        assert.deepEqual(reservedMeanwhile, ["20.00"], "no session opens meanwhile");
        assert.deepEqual(await readReservedLateFee(reservationId), [null]);
      }
      assert.equal(stripe.held().length, 1, "nothing was captured");
    });

    test("a capture Stripe refuses gives the late fees back; a lost answer keeps them for the same capture", async () => {
      const reservationId = await createReservation();
      await owesLateFee(reservationId, "20.00");
      const stripe = stripeWithCard();
      assert.equal((await request(reservationId, stripe)).ok, true);
      const captureWith = (failure: Error | null, amount = "20") =>
        hold.captureDepositHold(
          { ...settlement(reservationId), amount, lateFeeAmount: amount, reason: "" },
          failure
            ? {
                ...depsOf(stripe),
                stripe: { ...stripe.port, capture: () => Promise.reject(failure) },
              }
            : depsOf(stripe),
        );
      const refused = new Stripe.errors.StripeInvalidRequestError({
        type: "invalid_request_error",
        message: "This PaymentIntent could not be captured",
      });
      const failed = { ok: false, error: "errors.stripe.captureFailed" };
      assert.deepEqual(await captureWith(refused), failed);
      assert.deepEqual(await readReservedLateFee(reservationId), [null]);

      assert.deepEqual(await captureWith(new Error("socket hang up")), failed);
      assert.deepEqual(await readReservedLateFee(reservationId), ["20.00"]);
      assert.equal(await collectByHand(reservationId, "20.00"), "PAYMENT_EXCEEDS_LATE_FEE");
      assert.deepEqual(await captureWith(null, "15"), {
        ok: false,
        error: "errors.lateFee.captureInProgress",
      });
      assert.equal((await captureWith(null)).ok, true);
      assert.equal((await readLateFeePayments(reservationId)).length, 1);
    });

    test("a capture refused because an earlier one took the hold keeps the late fees until it is recorded", async () => {
      const reservationId = await createReservation();
      await owesLateFee(reservationId, "20.00");
      const stripe = stripeWithCard();
      assert.equal((await request(reservationId, stripe)).ok, true);
      const [intent] = stripe.held();
      const capture = (amount: string, port: DepositHoldStripe["capture"]) =>
        hold.captureDepositHold(
          { ...settlement(reservationId), amount, lateFeeAmount: "20", reason: "wheel" },
          { ...depsOf(stripe), stripe: { ...stripe.port, capture: port } },
        );
      const failed = { ok: false, error: "errors.stripe.captureFailed" };
      // Stripe took it, and its answer was lost.
      const lost = await capture("30", async (...args) => {
        await stripe.port.capture(...args);
        throw new Error("socket hang up");
      });
      assert.deepEqual(lost, failed);
      // Asked again for another total: it may be captured already, and waits.
      assert.deepEqual(await capture("25", neverAsked), {
        ok: false,
        error: "errors.lateFee.captureInProgress",
      });
      // The same one is asked again, and refused as captured: the late fees stay reserved.
      const again = await capture("30", async () => {
        throw new Stripe.errors.StripeInvalidRequestError({
          type: "invalid_request_error",
          message: "This PaymentIntent has already been captured",
        });
      });
      assert.deepEqual(again, failed);
      assert.equal(await collectByHand(reservationId, "20.00"), "PAYMENT_EXCEEDS_LATE_FEE");
      // The webhook records the first.
      await settle(reservationId, stripe, intent.id);
      assert.deepEqual(await depositLedgerOf(reservationId), { retained: 3000, remaining: 0 });
      assert.deepEqual(await readReservedLateFee(reservationId), [null]);
    });

    test("late fees paid all the same while their reservation lapsed: what was captured for them goes back", async () => {
      const reservationId = await createReservation();
      await owesLateFee(reservationId, "20.00");
      const stripe = stripeWithCard();
      assert.equal((await request(reservationId, stripe)).ok, true);
      const result = await hold.captureDepositHold(
        { ...settlement(reservationId), amount: "30", lateFeeAmount: "20", reason: "wheel" },
        {
          ...depsOf(stripe),
          stripe: {
            ...stripe.port,
            capture: async (...args) => {
              await louezDb.db
                .update(louezDb.payments)
                .set({ lateFeeReservedUntil: new Date(Date.now() - 60_000) })
                .where(eq(louezDb.payments.reservationId, reservationId));
              assert.equal(await collectByHand(reservationId, "20.00", { record: true }), "ok");
              return stripe.port.capture(...args);
            },
          },
        },
      );
      assert.equal(result.ok, true);
      assert.deepEqual(
        (await readLateFeePayments(reservationId)).map((row) => row.source),
        [null],
      );
      assert.deepEqual(await depositLedgerOf(reservationId), { retained: 1000, remaining: 2000 });
    });

    test("a capture for late fees alone needs no reason, and takes at most what they still owe", async () => {
      const reservationId = await createReservation();
      await owesLateFee(reservationId, "20.00");
      const stripe = stripeWithCard();
      assert.equal((await request(reservationId, stripe)).ok, true);
      const capture = (amount: string, lateFeeAmount: string) =>
        hold.captureDepositHold(
          { ...settlement(reservationId), amount, lateFeeAmount, reason: "" },
          depsOf(stripe),
        );
      assert.deepEqual(await capture("25", "25"), {
        ok: false,
        error: "errors.lateFee.exceedsDue",
      });
      assert.deepEqual(await capture("25", "20"), { ok: false, error: "errors.reasonRequired" });
      assert.deepEqual(await capture("10", "20"), { ok: false, error: "errors.invalidAmount" });
      assert.equal(stripe.held().length, 1, "nothing reached Stripe");
      assert.equal((await capture("20", "20")).ok, true);
      assert.equal((await readLateFeePayments(reservationId)).length, 1);
    });

    test("a capture or a release is refused before Stripe when nothing is held, or for nothing", async () => {
      const stripe = stripeWithCard();
      const unheld = await createReservation();
      const held = await createReservation();
      assert.equal((await request(held, stripe)).ok, true);
      const capture = (reservationId: string, amount: string, reason: string) =>
        hold.captureDepositHold({ ...settlement(reservationId), amount, reason }, depsOf(stripe));

      assert.deepEqual(await capture(unheld, "10", "scratch"), {
        ok: false,
        error: "errors.stripe.noActiveAuthorization",
      });
      assert.deepEqual(await hold.releaseDepositHold(settlement(unheld), depsOf(stripe)), {
        ok: false,
        error: "errors.stripe.noActiveAuthorization",
      });
      assert.deepEqual(await capture(held, "60", "scratch"), {
        ok: false,
        error: "errors.invalidAmount",
      });
      assert.deepEqual(await capture(held, "10", " "), {
        ok: false,
        error: "errors.reasonRequired",
      });
      assert.equal(stripe.held().length, 1);
      assert.equal((await readDeposit(held))?.status, "authorized");
    });

    test("a capture amount is the text typed, judged before Stripe is asked anything; its minor units come from that text", async () => {
      /** The fake, with every call to Stripe that a capture makes counted. */
      const counted = (stripe: FakeDepositStripe) => {
        const asked: string[] = [];
        const deps: DepositCaptureDeps = {
          ...depsOf(stripe),
          stripe: {
            ...stripe.port,
            readIntent: (accountId, paymentIntentId) => {
              asked.push("readIntent");
              return stripe.port.readIntent(accountId, paymentIntentId);
            },
            capture: (accountId, paymentIntentId, amountMinor) => {
              asked.push(`capture ${amountMinor}`);
              return stripe.port.capture(accountId, paymentIntentId, amountMinor);
            },
          },
        };
        return { asked, deps };
      };

      // Euros: too many decimals, an exponent, anything but text are refused, and
      // Stripe is never asked.
      const euros = await createReservation();
      const eurStripe = stripeWithCard();
      assert.equal((await request(euros, eurStripe)).ok, true);
      const eur = counted(eurStripe);
      const capture = (reservationId: string, amount: unknown, deps: DepositCaptureDeps) =>
        hold.captureDepositHold(
          { ...settlement(reservationId), amount: amount as string, reason: "scratch" },
          deps,
        );
      for (const [amount, error] of [
        ["19.999", "errors.amountTooPrecise"],
        ["1.005", "errors.amountTooPrecise"],
        ["5e2", "errors.invalidAmount"],
        [5, "errors.invalidAmount"],
        [["5"], "errors.invalidAmount"],
        [null, "errors.invalidAmount"],
        ["50.01", "errors.invalidAmount"],
      ] as const) {
        assert.deepEqual(
          await capture(euros, amount, eur.deps),
          { ok: false, error },
          JSON.stringify(amount),
        );
      }
      assert.deepEqual(eur.asked, [], "Stripe is never asked");
      assert.equal((await readDeposit(euros))?.status, "authorized");

      // Half a euro, as a number input may give it: exactly 50 cents.
      const half = await capture(euros, "0.5", eur.deps);
      assert.equal(half.ok && half.amountCapturedMinor, 50);
      assert.deepEqual(eur.asked, ["readIntent", "capture 50"]);

      // Yen: half a yen is refused before Stripe; 1500 yen captures 1500 units.
      const yen = await createReservation({ currency: "JPY", depositAmount: "5000.00" });
      const jpyStripe = stripeWithCard();
      assert.equal((await request(yen, jpyStripe)).ok, true);
      const jpy = counted(jpyStripe);
      assert.deepEqual(await capture(yen, "0.5", jpy.deps), {
        ok: false,
        error: "errors.amountTooPrecise",
      });
      assert.deepEqual(jpy.asked, []);
      const whole = await capture(yen, "1500", jpy.deps);
      assert.equal(whole.ok && whole.amountCapturedMinor, 1500);
      assert.deepEqual(jpy.asked, ["readIntent", "capture 1500"]);
    });

    test("a release answered late leaves the hold the reservation took meanwhile, and its capture", async () => {
      const reservationId = await createReservation();
      const stripe = stripeWithCard();
      assert.equal((await request(reservationId, stripe)).ok, true);
      const first = stripe.held()[0].id;
      let second = "";

      // Stripe cancels the first hold; before the dashboard records it, the webhook
      // does, the customer authorizes again, and the store captures that hold.
      const paused: DepositCaptureDeps = {
        ...depsOf(stripe),
        stripe: {
          ...stripe.port,
          release: async (accountId, paymentIntentId) => {
            const intent = await stripe.port.release(accountId, paymentIntentId);
            assert.equal(await settle(reservationId, stripe, first), "released");
            second = (await customerAuthorizes(reservationId, stripe)).intent.id;
            const capture = await hold.captureDepositHold(
              { ...settlement(reservationId), amount: "50", reason: "lost" },
              depsOf(stripe),
            );
            assert.equal(capture.ok, true);
            return intent;
          },
        },
      };
      const released = await hold.releaseDepositHold(settlement(reservationId), paused);

      assert.equal(released.ok, true);
      assert.deepEqual(await readDeposit(reservationId), {
        status: "captured",
        paymentIntentId: second,
        paymentMethodId: "pm_customer",
      });
      assert.deepEqual(await holdStates(reservationId), [
        ["cancelled", first],
        ["completed", second],
      ]);
      assert.deepEqual(await readCaptures(reservationId), [
        { paymentIntentId: second, amount: "50.00", status: "completed" },
      ]);
      assert.equal(stripe.intentOf(ACCOUNT, second).status, "succeeded");
    });

    test("a release that Stripe refuses, because the capture won, records nothing", async () => {
      const reservationId = await createReservation();
      const stripe = stripeWithCard();
      assert.equal((await request(reservationId, stripe)).ok, true);
      const [intent] = stripe.held();

      // Both read the hold as authorized; the capture reaches Stripe first.
      const racing: DepositCaptureDeps = {
        ...depsOf(stripe),
        stripe: {
          ...stripe.port,
          release: async (accountId, paymentIntentId) => {
            const capture = await hold.captureDepositHold(
              { ...settlement(reservationId), amount: "50", reason: "lost" },
              depsOf(stripe),
            );
            assert.equal(capture.ok, true);
            return stripe.port.release(accountId, paymentIntentId);
          },
        },
      };
      const released = await hold.releaseDepositHold(settlement(reservationId), racing);

      assert.deepEqual(released, { ok: false, error: "errors.stripe.releaseFailed" });
      assert.equal(stripe.intentOf(ACCOUNT, intent.id).status, "succeeded");
      assert.equal((await readDeposit(reservationId))?.status, "captured");
      assert.deepEqual(await holdStates(reservationId), [["completed", intent.id]]);
      assert.equal((await readCaptures(reservationId)).length, 1);
    });

    test("a capture that Stripe refuses, because the release won, records nothing", async () => {
      const reservationId = await createReservation();
      const stripe = stripeWithCard();
      assert.equal((await request(reservationId, stripe)).ok, true);
      const [intent] = stripe.held();

      // Both read the hold as authorized; the release reaches Stripe first.
      const racing: DepositCaptureDeps = {
        ...depsOf(stripe),
        stripe: {
          ...stripe.port,
          capture: async (accountId, paymentIntentId, amountMinor) => {
            const release = await hold.releaseDepositHold(
              settlement(reservationId),
              depsOf(stripe),
            );
            assert.equal(release.ok, true);
            return stripe.port.capture(accountId, paymentIntentId, amountMinor);
          },
        },
      };
      const captured = await hold.captureDepositHold(
        { ...settlement(reservationId), amount: "50", reason: "lost" },
        racing,
      );

      assert.deepEqual(captured, { ok: false, error: "errors.stripe.captureFailed" });
      assert.equal(stripe.intentOf(ACCOUNT, intent.id).status, "canceled");
      assert.equal((await readDeposit(reservationId))?.status, "released");
      assert.deepEqual(await holdStates(reservationId), [["cancelled", intent.id]]);
      assert.deepEqual(await readCaptures(reservationId), []);
    });

    test("a release recorded after the capture leaves the captured hold", async () => {
      const reservationId = await createReservation();
      const stripe = stripeWithCard();
      assert.equal((await request(reservationId, stripe)).ok, true);
      const [intent] = stripe.held();
      const authorized = stripe.toIntent(intent);
      assert.equal(
        (
          await hold.captureDepositHold(
            { ...settlement(reservationId), amount: "50", reason: "lost" },
            depsOf(stripe),
          )
        ).ok,
        true,
      );

      // A release written from what was known before the capture: a hold only moves
      // forward, so the money stays recorded.
      const settled = await holdWrites.settleDepositIntent(louezDb.db, {
        reservationId,
        accountId: ACCOUNT,
        intent: { ...authorized, status: "canceled" },
        actorUserId: null,
      });

      assert.equal(settled.status === "settled" && settled.outcome, "stale");
      assert.equal((await readDeposit(reservationId))?.status, "captured");
      assert.deepEqual(await holdStates(reservationId), [["completed", intent.id]]);
      assert.equal((await readCaptures(reservationId)).length, 1);
    });
  });
});

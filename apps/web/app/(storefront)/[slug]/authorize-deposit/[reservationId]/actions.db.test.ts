import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import * as nodeModule from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { after, before, beforeEach, describe, test } from "node:test";

import { eq } from "drizzle-orm";

import {
  createTestDatabase,
  raceOnOpenTransaction,
  skipWithoutTestDatabase,
  type TestDatabase,
} from "@louez/db/testing";

import type { DepositIntent } from "@/lib/reservations/util.deposit-hold-transition";

// The customer's own authorization of a deposit, on the store's page: its PaymentIntent
// is created on the store's account of today and recorded before the customer gets it,
// then confirmed on that account, whatever account the store holds by then. Stripe,
// the store's lookup, the customer's sign-in link and the outbox are replaced; the
// database is real.

const directory = mkdtempSync(join(tmpdir(), "louez-authorize-deposit-"));
const stubsPath = join(directory, "stubs.cjs");
writeFileSync(stubsPath, "module.exports = globalThis.__louezAuthorizeDepositStubs;");
after(() => rmSync(directory, { recursive: true }));

/** What the actions have replaced. */
const STUBBED = new Set([
  "@/lib/storefront/get-store-by-slug",
  "@/lib/customer-auth/instant-access",
  "@/lib/reservations/deposit-hold-live",
  "@/lib/reservations/deposit-hold-stripe",
  "@/lib/stripe",
]);

/** The PaymentIntents of the fake Stripe, by account and id. */
const intents = new Map<string, DepositIntent>();
const created: Array<{ accountId: string; amount: number }> = [];
const readOn: string[] = [];
/** The PaymentIntents Stripe was asked to cancel, by account. */
const cancelled: string[] = [];
/** Runs once Stripe created a PaymentIntent, before the action records it. */
let afterCreate: ((reservationId: string) => Promise<void>) | null = null;
let louezDbForStubs: typeof import("@louez/db") | null = null;

const stubs = {
  // The store as the storefront reads it, from the database.
  getStoreBySlug: async (slug: string) => {
    if (!louezDbForStubs) throw new Error("The database is not loaded");
    const { db, stores } = louezDbForStubs;
    const [store] = await db.select().from(stores).where(eq(stores.slug, slug));
    return store ?? null;
  },
  INSTANT_ACCESS_SHORT_TTL_MS: 60_000,
  createReservationInstantAccessUrl: async (input: { reservationId: string }) =>
    `https://shop.test/r/${input.reservationId}`,
  depositHoldDeps: { dispatchEffects: () => {} },
  stripeDepositHold: {
    readIntent: async (accountId: string, paymentIntentId: string) => {
      readOn.push(accountId);
      const intent = intents.get(`${accountId}:${paymentIntentId}`);
      if (!intent) throw new Error("No such payment_intent");
      return intent;
    },
    release: async (accountId: string, paymentIntentId: string) => {
      cancelled.push(`${accountId}:${paymentIntentId}`);
      const intent = intents.get(`${accountId}:${paymentIntentId}`);
      if (!intent) throw new Error("No such payment_intent");
      const canceled = { ...intent, status: "canceled" };
      intents.set(`${accountId}:${paymentIntentId}`, canceled);
      return canceled;
    },
  },
  toStripeCents: (amount: number) => Math.round(amount * 100),
  createDepositAuthorizationIntent: async (input: {
    stripeAccountId: string;
    amount: number;
    currency: string;
    reservationId: string;
  }) => {
    created.push({ accountId: input.stripeAccountId, amount: input.amount });
    const paymentIntentId = `pi_customer_${created.length}`;
    intents.set(`${input.stripeAccountId}:${paymentIntentId}`, {
      paymentIntentId,
      status: "requires_payment_method",
      amountMinor: input.amount,
      capturedMinor: 0,
      currency: input.currency.toUpperCase(),
      captureBefore: null,
      captureMethod: "manual",
      customerId: null,
      paymentMethodId: null,
      chargeId: null,
      attemptId: null,
      reservationId: input.reservationId,
    });
    await afterCreate?.(input.reservationId);
    return {
      paymentIntentId,
      clientSecret: `${paymentIntentId}_secret`,
      status: "requires_payment_method",
    };
  },
};
Reflect.set(globalThis, "__louezAuthorizeDepositStubs", stubs);

Reflect.get(
  nodeModule,
  "registerHooks",
)({
  resolve(
    specifier: string,
    context: { parentURL?: string },
    next: (specifier: string, context: unknown) => unknown,
  ) {
    if (specifier === "server-only") return { url: "node:module", shortCircuit: true };
    const parent = context.parentURL ? decodeURIComponent(context.parentURL) : "";
    if (
      parent.endsWith("/authorize-deposit/[reservationId]/actions.ts") &&
      STUBBED.has(specifier)
    ) {
      return { url: pathToFileURL(stubsPath).href, shortCircuit: true };
    }
    return next(specifier, context);
  },
});

const STORE = "store_authz_deposit";
const SLUG = "authorize-deposit";
const FIRST_ACCOUNT = "acct_authorize_first";
const NEXT_ACCOUNT = "acct_authorize_next";

describe(
  "the customer's deposit authorization page (database)",
  { skip: skipWithoutTestDatabase() },
  () => {
    let database: TestDatabase;
    let louezDb: typeof import("@louez/db");
    let actions: typeof import("./actions");
    let counter = 0;

    before(async () => {
      database = await createTestDatabase("authorize_deposit");
      louezDb = await import("@louez/db");
      louezDbForStubs = louezDb;
      actions = await import("./actions");
      await louezDb.db.insert(louezDb.stores).values({
        id: STORE,
        userId: "owner",
        name: "Authorize deposit",
        slug: SLUG,
        stripeAccountId: FIRST_ACCOUNT,
        stripeChargesEnabled: true,
      });
      await louezDb.db.insert(louezDb.customers).values({
        id: "customer_authorize",
        storeId: STORE,
        email: "renter@authorize.test",
        firstName: "Renter",
        lastName: "Test",
      });
    });

    after(async () => {
      await louezDb?.db.$client.end();
      await database?.drop();
    });

    beforeEach(() => {
      intents.clear();
      created.length = 0;
      readOn.length = 0;
      cancelled.length = 0;
      afterCreate = null;
    });

    const moveStore = (stripeAccountId: string | null) =>
      louezDb.db
        .update(louezDb.stores)
        .set({ stripeAccountId, stripeChargesEnabled: stripeAccountId !== null })
        .where(eq(louezDb.stores.id, STORE));

    const archive = async (reservationId: string) => {
      await louezDb.db
        .update(louezDb.reservations)
        .set({ status: "cancelled", archivedAt: new Date() })
        .where(eq(louezDb.reservations.id, reservationId));
    };

    /** The PaymentIntents the page recorded as handed to the customer. */
    const handedOut = async (reservationId: string) =>
      (
        await louezDb.db
          .select({ metadata: louezDb.reservationActivity.metadata })
          .from(louezDb.reservationActivity)
          .where(eq(louezDb.reservationActivity.reservationId, reservationId))
      ).flatMap(({ metadata }) =>
        metadata?.kind === "deposit_customer_intent" ? [String(metadata.paymentIntentId)] : [],
      );

    /** A reservation whose deposit the customer is asked to authorize, and its link's token. */
    async function reservationToAuthorize() {
      const id = `res_authorize_${String(++counter).padStart(7, "0")}`;
      await louezDb.db.insert(louezDb.reservations).values({
        id,
        storeId: STORE,
        customerId: "customer_authorize",
        number: `A-${counter}`,
        status: "confirmed",
        startDate: new Date("2031-03-12T09:00:00.000Z"),
        endDate: new Date("2031-03-14T09:00:00.000Z"),
        subtotalAmount: "100.00",
        depositAmount: "50.00",
        totalAmount: "100.00",
        depositStatus: "pending",
        currency: "EUR",
        source: "manual",
      });
      const token = `token_authorize_${counter}`;
      await louezDb.db.insert(louezDb.verificationCodes).values({
        id: `vc_authorize_${counter}`,
        email: "renter@authorize.test",
        storeId: STORE,
        code: "",
        type: "instant_access",
        token,
        reservationId: id,
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
        createdAt: new Date(),
      });
      return { reservationId: id, token };
    }

    test("created on the store's account, confirmed there after the store moved or disconnected", async () => {
      for (const next of [NEXT_ACCOUNT, null]) {
        await moveStore(FIRST_ACCOUNT);
        const { reservationId, token } = await reservationToAuthorize();
        const input = { slug: SLUG, reservationId, token };

        const started = await actions.createDepositPaymentIntent(input);
        assert.ok(started.ok, JSON.stringify(started));
        assert.equal(started.stripeAccountId, FIRST_ACCOUNT);
        const paymentIntentId = started.clientSecret.replace(/_secret$/, "");

        // The customer enters the card on the first account; the store moves meanwhile.
        const intent = intents.get(`${FIRST_ACCOUNT}:${paymentIntentId}`);
        assert.ok(intent);
        intents.set(`${FIRST_ACCOUNT}:${paymentIntentId}`, {
          ...intent,
          status: "requires_capture",
          paymentMethodId: "pm_customer",
          chargeId: "ch_customer",
        });
        await moveStore(next);

        const confirmed = await actions.confirmDepositAuthorization({ ...input, paymentIntentId });

        assert.deepEqual(confirmed, {
          ok: true,
          redirectUrl: `https://shop.test/r/${reservationId}`,
        });
        assert.deepEqual(readOn, [FIRST_ACCOUNT], String(next));
        readOn.length = 0;
        const [reservation] = await louezDb.db
          .select({
            status: louezDb.reservations.depositStatus,
            paymentIntentId: louezDb.reservations.depositPaymentIntentId,
          })
          .from(louezDb.reservations)
          .where(eq(louezDb.reservations.id, reservationId));
        assert.deepEqual(reservation, { status: "authorized", paymentIntentId });
        const holds = await louezDb.db
          .select({ status: louezDb.payments.status, account: louezDb.payments.stripeAccountId })
          .from(louezDb.payments)
          .where(eq(louezDb.payments.reservationId, reservationId));
        assert.deepEqual(holds, [{ status: "authorized", account: FIRST_ACCOUNT }]);
      }
    });

    test("an archived reservation's link opens no page and creates no PaymentIntent; one the customer confirmed before is still recorded", async () => {
      await moveStore(FIRST_ACCOUNT);
      const { reservationId, token } = await reservationToAuthorize();
      const input = { slug: SLUG, reservationId, token };
      // Handed out while the reservation was in use, and confirmed at Stripe.
      const started = await actions.createDepositPaymentIntent(input);
      assert.ok(started.ok, JSON.stringify(started));
      const paymentIntentId = started.clientSecret.replace(/_secret$/, "");
      const intent = intents.get(`${FIRST_ACCOUNT}:${paymentIntentId}`);
      assert.ok(intent);
      intents.set(`${FIRST_ACCOUNT}:${paymentIntentId}`, {
        ...intent,
        status: "requires_capture",
        paymentMethodId: "pm_customer",
        chargeId: "ch_customer",
      });
      await archive(reservationId);

      assert.deepEqual(await actions.getDepositAuthorizationData(input), {
        ok: false,
        error: "invalid_token",
      });
      assert.deepEqual(await actions.createDepositPaymentIntent(input), {
        ok: false,
        error: "invalid_token",
      });
      assert.equal(created.length, 1, "no other PaymentIntent");
      assert.deepEqual(await handedOut(reservationId), [paymentIntentId]);

      // The money the customer already authorized is recorded as Stripe holds it.
      const confirmed = await actions.confirmDepositAuthorization({ ...input, paymentIntentId });
      assert.equal(confirmed.ok, true, JSON.stringify(confirmed));
      const [reservation] = await louezDb.db
        .select({ status: louezDb.reservations.depositStatus })
        .from(louezDb.reservations)
        .where(eq(louezDb.reservations.id, reservationId));
      assert.equal(reservation?.status, "authorized");
    });

    test("archived while its PaymentIntent is created: the customer gets nothing, and Stripe is asked to cancel it", async () => {
      await moveStore(FIRST_ACCOUNT);
      const { reservationId, token } = await reservationToAuthorize();
      afterCreate = archive;
      assert.deepEqual(
        await actions.createDepositPaymentIntent({ slug: SLUG, reservationId, token }),
        { ok: false, error: "invalid_token" },
      );
      assert.deepEqual(cancelled, [`${FIRST_ACCOUNT}:pi_customer_1`]);
      assert.deepEqual(await handedOut(reservationId), []);

      // The archive holds the reservation's lock while it archives: the record of the
      // PaymentIntent, waiting for it, reads the reservation as archived.
      afterCreate = null;
      const meanwhile = await reservationToAuthorize();
      const [answer] = await raceOnOpenTransaction(
        database,
        async (holder) => {
          await holder.query("SELECT id FROM reservations WHERE id = ? FOR UPDATE", [
            meanwhile.reservationId,
          ]);
          await holder.query(
            "UPDATE reservations SET reservation_status = 'cancelled', archived_at = UTC_TIMESTAMP() WHERE id = ?",
            [meanwhile.reservationId],
          );
        },
        [() => actions.createDepositPaymentIntent({ slug: SLUG, ...meanwhile })],
      );
      assert.deepEqual(answer, { ok: false, error: "invalid_token" });
      assert.deepEqual(cancelled, [
        `${FIRST_ACCOUNT}:pi_customer_1`,
        `${FIRST_ACCOUNT}:pi_customer_2`,
      ]);
      assert.deepEqual(await handedOut(meanwhile.reservationId), []);
    });

    test("the archive waits while the customer may still confirm the PaymentIntent handed to them", async () => {
      // packages/api is ES modules: its services need the CommonJS packages' names by hand.
      await import("@louez/mcp/testing/cjs-named-exports");
      const { readArchiveBlockers, CUSTOMER_INTENT_CONFIRMABLE_MS } =
        await import("@louez/api/services/reservation-archive");
      await moveStore(FIRST_ACCOUNT);
      const { reservationId, token } = await reservationToAuthorize();
      // Cancelled, so no rental is owed: the deposit alone keeps it out.
      await louezDb.db
        .update(louezDb.reservations)
        .set({ status: "cancelled" })
        .where(eq(louezDb.reservations.id, reservationId));
      const blockers = () =>
        readArchiveBlockers(louezDb.db, {
          id: reservationId,
          status: "cancelled",
          totalAmount: "100.00",
          currency: "EUR",
          depositStatus: "pending",
          depositAuthorizationExpiresAt: null,
        });
      assert.deepEqual(await blockers(), []);

      const started = await actions.createDepositPaymentIntent({
        slug: SLUG,
        reservationId,
        token,
      });
      assert.ok(started.ok, JSON.stringify(started));
      const paymentIntentId = started.clientSecret.replace(/_secret$/, "");
      assert.deepEqual(await blockers(), ["deposit_held"], "the customer may confirm it");

      // A declined card leaves a failed row: the customer may try again on it.
      await louezDb.db.insert(louezDb.payments).values({
        id: `pay_authorize_${counter}`,
        reservationId,
        amount: "50.00",
        type: "deposit_hold",
        method: "stripe",
        status: "failed",
        stripePaymentIntentId: paymentIntentId,
        currency: "EUR",
      });
      assert.deepEqual(await blockers(), ["deposit_held"]);

      // Past the life of its page, no one confirms it any more.
      await louezDb.db
        .update(louezDb.reservationActivity)
        .set({ createdAt: new Date(Date.now() - CUSTOMER_INTENT_CONFIRMABLE_MS - 60_000) })
        .where(eq(louezDb.reservationActivity.reservationId, reservationId));
      assert.deepEqual(await blockers(), []);
    });

    test("a store that takes no charges opens no authorization", async () => {
      await moveStore(null);
      const { reservationId, token } = await reservationToAuthorize();
      assert.deepEqual(
        await actions.createDepositPaymentIntent({ slug: SLUG, reservationId, token }),
        { ok: false, error: "stripe_not_configured" },
      );
      assert.equal(created.length, 0);
    });
  },
);

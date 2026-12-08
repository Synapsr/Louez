import assert from "node:assert/strict";
import * as nodeModule from "node:module";
import { after, before, describe, test } from "node:test";

import { eq } from "drizzle-orm";

import {
  createTestDatabase,
  readLockWaiters,
  skipWithoutTestDatabase,
  type LockWaiter,
  type TestDatabase,
  waitForLockWaits,
} from "@louez/db/testing";

import { closeNetworkForSuite } from "@/lib/testing/network-guard";

// The marketplace's checkout through its adapter and the customer's payment
// session, on a migrated database, against the marketplace's failure of the
// same booking. The checkout holds the booking's attempt while its adapter
// creates the payment session on another connection; the failure takes the
// reservation's lock, then the attempt. The payment session is told its caller
// holds the attempt, and never asks for the reservation's lock meanwhile: the
// database cannot see a wait that goes through the application, and would
// break such a cycle only by the lock timeout. Stripe is a fake: no network.
// A booking also needs its store on the marketplace: a quote taken before the
// owner hid the store from search engines holds nothing, and a hold made before
// starts no payment.

process.env.SKIP_ENV_VALIDATION = "true";
process.env.STRIPE_SECRET_KEY = "sk_test_stub";
process.env.MARKETPLACE_CATALOG_SECRET = "marketplace-secret";
delete process.env.NEXT_PUBLIC_POSTHOG_KEY;
// The store is billed by nobody here: no fee is planned, and none is asked of a service.
delete process.env.LOUEZ_BILLING;
delete process.env.BILLING_SERVICE_URL;

const FILES_SDK = new URL("../node_modules/files-sdk/dist/", import.meta.url);
const registerHooks = Reflect.get(nodeModule, "registerHooks");
if (typeof registerHooks !== "function") {
  throw new Error("This test requires node:module registerHooks");
}
registerHooks({
  resolve(
    specifier: string,
    context: unknown,
    next: (specifier: string, context: unknown) => unknown,
  ) {
    // The adapter's modules import Next.js-only guards and the file storage SDK.
    if (specifier === "server-only" || specifier === "@/lib/storage/files") {
      return { url: "node:module", shortCircuit: true };
    }
    // files-sdk exports ESM only, through an "import" condition the test's require misses.
    if (specifier === "files-sdk" || specifier.startsWith("files-sdk/")) {
      const entry = specifier === "files-sdk" ? "index.js" : `${specifier.slice(10)}/index.js`;
      return { url: new URL(entry, FILES_SDK).href, shortCircuit: true };
    }
    return next(specifier, context);
  },
});

const STORE = "store_mkt_checkout_01";
const ACCOUNT = "acct_mkt_checkout";
const CUSTOMER = "cus_mkt_checkout";
const PRODUCT = "prd_mkt_checkout_0001";
const QUOTE_SECRET = "quote-secret";

describe(
  "the marketplace's checkout and its failure (database)",
  { skip: skipWithoutTestDatabase() },
  () => {
    // No test of this suite reaches a provider: Stripe is a fake.
    closeNetworkForSuite();
    let database: TestDatabase;
    let louezDb: typeof import("@louez/db");
    let services: typeof import("@louez/api/services");
    let adapters: typeof import("./marketplace-booking");

    before(async () => {
      database = await createTestDatabase("marketplace_checkout");
      // DATABASE_URL now points at the test database.
      louezDb = await import("@louez/db");
      adapters = await import("./marketplace-booking");
      // packages/api is ES modules: its services need the CommonJS packages'
      // names by hand. Loaded last, as the mocks change how later modules load.
      await import("@louez/mcp/testing/cjs-named-exports");
      services = await import("@louez/api/services");
      const { getStripe } = await import("@/lib/stripe/client");
      const sessions = getStripe().checkout.sessions;
      Reflect.set(sessions, "create", async () => ({
        id: "cs_mkt_new",
        url: "https://checkout.stripe.test/cs_mkt_new",
        expires_at: 1_900_000_000,
      }));
      Reflect.set(sessions, "expire", async (id: string) => ({ id, status: "expired" }));

      await louezDb.db.insert(louezDb.stores).values({
        id: STORE,
        userId: "owner_mkt_checkout",
        name: "Marketplace checkout",
        slug: "mkt-checkout",
        settings: { reservationMode: "payment", advanceNoticeMinutes: 0, currency: "EUR" },
        stripeAccountId: ACCOUNT,
        stripeChargesEnabled: true,
      });
      await louezDb.db.insert(louezDb.storeMarketplaceChannels).values({
        storeId: STORE,
        enabledByOwner: true,
        status: "published",
        publishedAt: new Date(Date.now() - 86_400_000),
      });
      await louezDb.db.insert(louezDb.products).values({
        id: PRODUCT,
        storeId: STORE,
        name: "Tente 3 places",
        price: "10.00",
        pricingMode: "day",
        quantity: 5,
      });
      await louezDb.db.insert(louezDb.customers).values({
        id: CUSTOMER,
        storeId: STORE,
        email: "renter@marketplace.test",
        firstName: "Renter",
        lastName: "Marketplace",
      });
    });

    after(async () => {
      await louezDb?.db.$client.end();
      await database?.drop();
    });

    /**
     * A marketplace booking whose first checkout session expired unpaid: its
     * payment cancelled by the expiry, its attempt still `checkout_pending`.
     */
    async function bookingWithExpiredSession() {
      const id = "res_mkt_checkout_0001";
      await louezDb.db.insert(louezDb.reservations).values({
        id,
        storeId: STORE,
        customerId: CUSTOMER,
        number: id,
        status: "pending",
        startDate: new Date("2031-04-10T09:00:00.000Z"),
        endDate: new Date("2031-04-12T09:00:00.000Z"),
        subtotalAmount: "10.00",
        depositAmount: "0.00",
        totalAmount: "10.00",
        currency: "EUR",
        source: "marketplace",
      });
      await louezDb.db.insert(louezDb.marketplaceBookingAttempts).values({
        id: "att_mkt_checkout_0001",
        bookingAttemptId: "7c9e6679-7425-40de-944b-e07fc1f90ae7",
        storeId: STORE,
        quoteTokenHash: "0".repeat(64),
        holdId: id,
        reservationId: id,
        status: "checkout_pending",
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      });
      await louezDb.db.insert(louezDb.payments).values({
        id: "pay_mkt_expired_0001",
        reservationId: id,
        amount: "10.00",
        type: "rental",
        method: "stripe",
        status: "cancelled",
        stripeCheckoutSessionId: "cs_mkt_expired",
        stripeAccountId: ACCOUNT,
        origin: "customer_session",
        currency: "EUR",
      });
      return { id, bookingAttemptId: "7c9e6679-7425-40de-944b-e07fc1f90ae7" };
    }

    test("the checkout's payment session, while the checkout holds the attempt, never waits for the reservation the failure holds", async () => {
      const { id, bookingAttemptId } = await bookingWithExpiredSession();
      const observer = await database.connect();
      /** Every transaction seen waiting while the payment session ran. */
      const seen: LockWaiter[] = [];
      let failure: Promise<unknown> | undefined;
      let checkout: unknown;

      try {
        checkout = await services
          .checkoutMarketplaceBooking({
            input: {
              holdId: id,
              bookingAttemptId,
              successUrl: "https://marketplace.test/success",
              cancelUrl: "https://marketplace.test/cancel",
            },
            adapter: {
              ...adapters.marketplaceCheckoutAdapter,
              createCheckout: async (input) => {
                // The checkout holds the attempt. The failure of the booking's first
                // session takes the reservation's lock, then waits for the attempt.
                failure = services
                  .failMarketplaceBookingAttempt(id, async () => {})
                  .then(
                    () => "finished",
                    (error: unknown) => error,
                  );
                await waitForLockWaits(observer, database.name, 1);
                // The payment session runs while both are held; its waits are read until it ends.
                let ended = false;
                const session = adapters.marketplaceCheckoutAdapter
                  .createCheckout(input)
                  .finally(() => {
                    ended = true;
                  });
                while (!ended) {
                  seen.push(...(await readLockWaiters(observer, database.name)));
                  await new Promise((resolve) => setTimeout(resolve, 10));
                }
                return session;
              },
            },
          })
          .catch((error: unknown) => error);
        await failure;
      } finally {
        await observer.end();
      }

      // While the payment session ran, the failure waited for the attempt the
      // checkout holds, and nothing waited for the reservation the failure holds.
      const waitedForReservation = seen.filter((waiter) =>
        waiter.waitsFor.some((row) => row.table === "reservations" && row.id === id),
      );
      assert.deepEqual(waitedForReservation, [], "no transaction waited for the reservation");
      assert.ok(
        seen.some((waiter) =>
          waiter.waitsFor.some((row) => row.table === "marketplace_booking_attempts"),
        ),
        "the failure was seen waiting for the attempt",
      );
      assert.ok(
        seen.every((waiter) =>
          waiter.waitsFor.every((row) => row.table === "marketplace_booking_attempts"),
        ),
        JSON.stringify(seen),
      );

      // Both end: the checkout with its new session, the failure once it commits.
      assert.deepEqual(checkout, {
        checkoutUrl: "https://checkout.stripe.test/cs_mkt_new",
        reservationId: id,
      });
      assert.equal(await failure, "finished");

      // The new session's payment is the booking's open one.
      const rows = await louezDb.db
        .select({
          status: louezDb.payments.status,
          session: louezDb.payments.stripeCheckoutSessionId,
        })
        .from(louezDb.payments)
        .where(eq(louezDb.payments.reservationId, id));
      assert.deepEqual(
        rows.sort((a, b) => String(a.session).localeCompare(String(b.session))),
        [
          { status: "cancelled", session: "cs_mkt_expired" },
          { status: "pending", session: "cs_mkt_new" },
        ],
      );
      // The failure read the payments once it held the attempt: the new session may
      // still be paid, so the booking and its attempt are kept.
      const [booking] = await louezDb.db
        .select({ status: louezDb.reservations.status })
        .from(louezDb.reservations)
        .where(eq(louezDb.reservations.id, id));
      assert.equal(booking?.status, "pending");
      const [attempt] = await louezDb.db
        .select({ status: louezDb.marketplaceBookingAttempts.status })
        .from(louezDb.marketplaceBookingAttempts)
        .where(eq(louezDb.marketplaceBookingAttempts.reservationId, id));
      assert.equal(attempt?.status, "checkout_pending");
    });

    /** The owner hides the store from search engines, or shows it again. */
    const setSearchIndexing = (allowSearchIndexing: boolean) =>
      louezDb.db
        .update(louezDb.stores)
        .set({ allowSearchIndexing })
        .where(eq(louezDb.stores.id, STORE));

    const quote = () =>
      services.quoteMarketplaceBooking({
        input: {
          storeId: STORE,
          startAt: "2031-05-10T09:00:00.000Z",
          endAt: "2031-05-12T09:00:00.000Z",
          locale: "fr",
          items: [{ productId: PRODUCT, quantity: 1 }],
        },
        mediaBaseUrl: "https://media.marketplace.test",
        runReservationEffects: async () => {},
        secret: QUOTE_SECRET,
      });

    const hold = (quoteToken: string, bookingAttemptId: string) =>
      services.holdMarketplaceBooking({
        adapter: adapters.marketplaceHoldAdapter,
        input: {
          quoteToken,
          bookingAttemptId,
          customer: { email: "hiker@marketplace.test", firstName: "Hiker", lastName: "Trail" },
        },
        runReservationEffects: async () => {},
        secret: QUOTE_SECRET,
      });

    const refusedAsUnpublished = (error: unknown) => {
      assert.equal((error as { key?: string }).key, "unavailable");
      assert.deepEqual((error as { details?: unknown }).details, [
        { productId: PRODUCT, code: "channel_unpublished" },
      ]);
      return true;
    };

    test("a quote taken before the store is hidden from search engines holds nothing", async () => {
      const { quoteToken } = await quote();
      await setSearchIndexing(false);
      try {
        const bookingAttemptId = "1b4e28ba-2fa1-41d2-883f-0016d3cca427";
        await assert.rejects(hold(quoteToken, bookingAttemptId), refusedAsUnpublished);
        const [attempt] = await louezDb.db
          .select({
            status: louezDb.marketplaceBookingAttempts.status,
            reservationId: louezDb.marketplaceBookingAttempts.reservationId,
          })
          .from(louezDb.marketplaceBookingAttempts)
          .where(eq(louezDb.marketplaceBookingAttempts.bookingAttemptId, bookingAttemptId));
        assert.notEqual(attempt?.status, "holding");
        assert.ok(attempt?.reservationId);
        const written = await louezDb.db
          .select({ id: louezDb.reservations.id })
          .from(louezDb.reservations)
          .where(eq(louezDb.reservations.id, attempt.reservationId));
        assert.deepEqual(written, [], "no reservation was written");
      } finally {
        await setSearchIndexing(true);
      }

      // Shown again, the same quote holds the booking.
      const held = await hold(quoteToken, "6fa459ea-ee8a-4ca4-894e-db77e160355e");
      const [booking] = await louezDb.db
        .select({ status: louezDb.reservations.status })
        .from(louezDb.reservations)
        .where(eq(louezDb.reservations.id, held.holdId));
      assert.equal(booking?.status, "pending");
    });

    test("the open session is handed back on the account it was created on, after the store moved or while it is disconnected", async () => {
      const storeAccounts = [
        { stripeAccountId: "acct_mkt_moved", stripeChargesEnabled: true },
        { stripeAccountId: null, stripeChargesEnabled: false },
      ];
      try {
        for (const [index, account] of storeAccounts.entries()) {
          const id = `res_mkt_open_${index}`;
          const bookingAttemptId = `5d1f2a3b-0c4d-4e5f-8a6b-7c8d9e0f1a2${index}`;
          await louezDb.db.insert(louezDb.reservations).values({
            id,
            storeId: STORE,
            customerId: CUSTOMER,
            number: id,
            status: "pending",
            startDate: new Date("2031-05-10T09:00:00.000Z"),
            endDate: new Date("2031-05-12T09:00:00.000Z"),
            subtotalAmount: "10.00",
            depositAmount: "0.00",
            totalAmount: "10.00",
            currency: "EUR",
            source: "marketplace",
          });
          await louezDb.db.insert(louezDb.marketplaceBookingAttempts).values({
            id: `att_mkt_open_${index}`,
            bookingAttemptId,
            storeId: STORE,
            quoteTokenHash: String(index).repeat(64),
            holdId: id,
            reservationId: id,
            status: "checkout_pending",
            expiresAt: new Date(Date.now() + 60 * 60 * 1000),
          });
          await louezDb.db.insert(louezDb.payments).values({
            id: `pay_mkt_open_${index}`,
            reservationId: id,
            amount: "10.00",
            type: "rental",
            method: "stripe",
            status: "pending",
            stripeCheckoutSessionId: `cs_mkt_open_${index}`,
            stripeAccountId: ACCOUNT,
            origin: "customer_session",
            currency: "EUR",
          });
          await louezDb.db.update(louezDb.stores).set(account).where(eq(louezDb.stores.id, STORE));

          const readOn: string[] = [];
          const result = await services.checkoutMarketplaceBooking({
            adapter: {
              getCheckout: async (stripeAccountId, sessionId) => {
                readOn.push(stripeAccountId);
                return {
                  expiresAt: new Date(Date.now() + 30 * 60 * 1000),
                  paymentStatus: "unpaid",
                  status: "open",
                  url: `https://checkout.stripe.test/${sessionId}`,
                };
              },
              createCheckout: async () => {
                throw new Error("No new session while one is open");
              },
            },
            input: {
              holdId: id,
              bookingAttemptId,
              successUrl: "https://marketplace.test/success",
              cancelUrl: "https://marketplace.test/cancel",
            },
          });

          assert.deepEqual(result, {
            checkoutUrl: `https://checkout.stripe.test/cs_mkt_open_${index}`,
            reservationId: id,
          });
          assert.deepEqual(readOn, [ACCOUNT], String(account.stripeAccountId));
        }
      } finally {
        await louezDb.db
          .update(louezDb.stores)
          .set({ stripeAccountId: ACCOUNT, stripeChargesEnabled: true })
          .where(eq(louezDb.stores.id, STORE));
      }
    });

    test("a cancelled booking's open sessions are expired on the account each was created on, after the store moved", async () => {
      const id = "res_mkt_release_0001";
      await louezDb.db.insert(louezDb.reservations).values({
        id,
        storeId: STORE,
        customerId: CUSTOMER,
        number: id,
        status: "cancelled",
        startDate: new Date("2031-06-10T09:00:00.000Z"),
        endDate: new Date("2031-06-12T09:00:00.000Z"),
        subtotalAmount: "10.00",
        depositAmount: "0.00",
        totalAmount: "10.00",
        currency: "EUR",
        source: "marketplace",
      });
      const open = (index: number, stripeAccountId: string | null) => ({
        id: `pay_mkt_release_${index}`,
        reservationId: id,
        amount: "10.00",
        type: "rental" as const,
        method: "stripe" as const,
        status: "pending" as const,
        stripeCheckoutSessionId: `cs_mkt_release_${index}`,
        stripeAccountId,
        origin: "customer_session" as const,
        currency: "EUR",
      });
      // Created on the store's account before it moved; the second names none.
      await louezDb.db.insert(louezDb.payments).values([open(1, ACCOUNT), open(2, null)]);
      const sessions = (await import("@/lib/stripe/client")).getStripe().checkout.sessions;
      const expireAsked: Array<[string, string | undefined]> = [];
      Reflect.set(
        sessions,
        "expire",
        async (sessionId: string, options?: { stripeAccount?: string }) => {
          expireAsked.push([sessionId, options?.stripeAccount]);
          return { id: sessionId, status: "expired" };
        },
      );

      await adapters.marketplaceCancellationAdapter.releasePendingPayments({
        reservationId: id,
        storeStripeAccountId: "acct_mkt_moved",
      });

      assert.deepEqual(expireAsked.sort(), [
        ["cs_mkt_release_1", ACCOUNT],
        ["cs_mkt_release_2", "acct_mkt_moved"],
      ]);
      const statuses = await louezDb.db
        .select({ status: louezDb.payments.status })
        .from(louezDb.payments)
        .where(eq(louezDb.payments.reservationId, id));
      assert.deepEqual(
        statuses.map((row) => row.status),
        ["cancelled", "cancelled"],
      );
    });

    test("a hold made before the store is hidden from search engines starts no payment", async () => {
      const bookingAttemptId = "9a2b9d64-3c1e-4c0b-9a52-7f3a1e2b5c6d";
      const { holdId } = await hold((await quote()).quoteToken, bookingAttemptId);
      const sessions = (await import("@/lib/stripe/client")).getStripe().checkout.sessions;
      let created = 0;
      Reflect.set(sessions, "create", async () => {
        created += 1;
        return { id: "cs_mkt_hidden", url: "https://checkout.stripe.test/cs_mkt_hidden" };
      });

      await setSearchIndexing(false);
      try {
        await assert.rejects(
          services.checkoutMarketplaceBooking({
            adapter: adapters.marketplaceCheckoutAdapter,
            input: {
              holdId,
              bookingAttemptId,
              successUrl: "https://marketplace.test/success",
              cancelUrl: "https://marketplace.test/cancel",
            },
          }),
          refusedAsUnpublished,
        );
      } finally {
        await setSearchIndexing(true);
      }
      assert.equal(created, 0, "no Stripe session was opened");
    });
  },
);

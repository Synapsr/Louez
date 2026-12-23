import assert from "node:assert/strict";
import * as nodeModule from "node:module";
import { after, before, beforeEach, describe, test } from "node:test";

import { eq } from "drizzle-orm";

import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";

import { closeNetworkForSuite } from "@/lib/testing/network-guard";

// A store's payments on its own processor, from the page the customer is sent to until
// Louez knows what became of it: recorded once, whichever of the return, the processor's
// event and the cron's pass comes first; read where it was opened, even after the store
// chose another processor; closed at the processor past its lifetime. Mollie is a fake
// that keeps its pages in memory, behind `fetch`. The database is real.

process.env.SKIP_ENV_VALIDATION = "true";
process.env.STRIPE_SECRET_KEY = "sk_test_stub";
process.env.INTEGRATION_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64url");
process.env.NEXT_PUBLIC_APP_URL = "https://app.example.com";
delete process.env.NEXT_PUBLIC_POSTHOG_KEY;
delete process.env.LOUEZ_BILLING;
delete process.env.BILLING_SERVICE_URL;

const FILES_SDK = new URL("../../node_modules/files-sdk/dist/", import.meta.url);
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
    if (specifier === "server-only") return { url: "node:module", shortCircuit: true };
    if (specifier === "files-sdk" || specifier.startsWith("files-sdk/")) {
      const entry = specifier === "files-sdk" ? "index.js" : `${specifier.slice(10)}/index.js`;
      return { url: new URL(entry, FILES_SDK).href, shortCircuit: true };
    }
    return next(specifier, context);
  },
});

const STORE = "store_processor";
const OTHER_STORE = "store_processor_2";
const SLUG = "processor-shop";
const CUSTOMER = "customer_processor";
const CONNECTION = "connection_processor1";
const OTHER_CONNECTION = "connection_processor2";
const API_KEY = "live_dHar4XY7LxsDOtmnkVtjNVWXLSlXsM";
const MINUTE = 60 * 1000;

interface MolliePage {
  status: "open" | "pending" | "paid" | "canceled" | "expired";
  value: string;
  currency: string;
  cancelable: boolean;
  redirectUrl: string;
  webhookUrl: string | null;
}

describe(
  "payments on the store's own processor (database)",
  {
    skip: skipWithoutTestDatabase(),
  },
  () => {
    // No test of this suite reaches a provider: Mollie is a fake.
    closeNetworkForSuite();

    let database: TestDatabase;
    let louezDb: typeof import("@louez/db");
    let start: typeof import("@/lib/reservations/start-checkout-payment");
    let resume: typeof import("@/lib/reservations/resume-checkout-payment");
    let session: typeof import("@/lib/reservations/payment-session");
    let completion: typeof import("@/lib/reservations/complete-checkout-payment");
    let settle: typeof import("./settle-processor-sessions");
    let encrypt: typeof import("./connections").encryptCredentials;
    const realFetch = globalThis.fetch;
    let counter = 0;

    const pages = new Map<string, MolliePage>();
    let calls: string[] = [];
    /** What Mollie does instead of answering. */
    let mollieIs: "up" | "down" | "refusing" = "up";

    const page = (id: string): MolliePage => {
      const found = pages.get(id);
      if (!found) throw new Error(`No page ${id}`);
      return found;
    };
    const answer = (id: string) => {
      const { status, value, currency } = page(id);
      return {
        id,
        status,
        amount: { currency, value },
        ...(status === "paid" ? { paidAt: "2031-06-01T10:00:00+00:00" } : {}),
        _links: status === "open" ? { checkout: { href: `https://mollie.test/pay/${id}` } } : {},
      };
    };
    const mollie = async (url: URL, init: RequestInit | undefined): Promise<Response> => {
      const method = init?.method ?? "GET";
      const path = url.pathname.replace("/v2", "");
      calls.push(`${method} ${path}`);
      if (mollieIs === "down") throw new TypeError("fetch failed");
      if (mollieIs === "refusing") return new Response("{}", { status: 401 });
      assert.equal(new Headers(init?.headers).get("authorization"), `Bearer ${API_KEY}`);
      if (path === "/methods") {
        return Response.json({ _embedded: { methods: [{ id: "creditcard" }, { id: "ideal" }] } });
      }
      if (path === "/payments" && typeof init?.body === "string") {
        const body = JSON.parse(init.body);
        const id = `tr_${pages.size + 1}`;
        pages.set(id, {
          status: "open",
          value: body.amount.value,
          currency: body.amount.currency,
          cancelable: false,
          redirectUrl: body.redirectUrl,
          webhookUrl: body.webhookUrl ?? null,
        });
        return Response.json(answer(id));
      }
      const id = path.split("/")[2] ?? "";
      if (!pages.has(id)) return new Response("{}", { status: 404 });
      if (method === "DELETE") {
        const found = page(id);
        if (!found.cancelable || found.status !== "open")
          return new Response("{}", { status: 422 });
        found.status = "canceled";
      }
      return Response.json(answer(id));
    };

    before(async () => {
      database = await createTestDatabase("processor_payments");
      louezDb = await import("@louez/db");
      start = await import("@/lib/reservations/start-checkout-payment");
      resume = await import("@/lib/reservations/resume-checkout-payment");
      session = await import("@/lib/reservations/payment-session");
      completion = await import("@/lib/reservations/complete-checkout-payment");
      settle = await import("./settle-processor-sessions");
      ({ encryptCredentials: encrypt } = await import("./connections"));
      globalThis.fetch = (input, init) => {
        const url = new URL(input instanceof Request ? input.url : input);
        return url.host === "api.mollie.com" ? mollie(url, init) : realFetch(input, init);
      };

      for (const [id, slug, connection] of [
        [STORE, SLUG, CONNECTION],
        [OTHER_STORE, "processor-shop-2", OTHER_CONNECTION],
      ] as const) {
        await louezDb.db.insert(louezDb.stores).values({
          id,
          userId: "owner_processor",
          name: "Processor shop",
          slug,
          settings: { reservationMode: "payment", advanceNoticeMinutes: 0, currency: "EUR" },
          paymentProcessor: "mollie",
        });
        await louezDb.db.insert(louezDb.storePaymentConnections).values({
          id: connection,
          storeId: id,
          processor: "mollie",
          mode: "live",
          keyHint: "live_…lXsM",
          ...encrypt({ apiKey: API_KEY }),
        });
      }
      await louezDb.db.insert(louezDb.customers).values({
        id: CUSTOMER,
        storeId: STORE,
        email: "renter@example.test",
        firstName: "Renter",
        lastName: "Test",
      });
    });

    after(async () => {
      globalThis.fetch = realFetch;
      await louezDb?.db.$client.end();
      await database?.drop();
    });

    beforeEach(() => {
      calls = [];
      mollieIs = "up";
    });

    const store = {
      id: STORE,
      slug: SLUG,
      stripeAccountId: null,
      stripeChargesEnabled: false,
      paymentProcessor: "mollie",
      settings: { currency: "EUR" },
    };

    const insertReservation = async (status: "pending" | "confirmed", total = "125.00") => {
      counter += 1;
      const id = `res_processor_${counter}`;
      await louezDb.db.transaction((tx) =>
        louezDb.insertReservation(tx, {
          id,
          storeId: STORE,
          customerId: CUSTOMER,
          number: `P-${counter}`,
          status,
          startDate: new Date("2031-06-10T09:00:00Z"),
          endDate: new Date("2031-06-12T09:00:00Z"),
          subtotalAmount: total,
          depositAmount: "300.00",
          totalAmount: total,
          currency: "EUR",
          source: "online",
        }),
      );
      return id;
    };

    /** A storefront checkout sent to its payment page. */
    const openCheckout = async () => {
      const id = await insertReservation("pending");
      type Input = Parameters<typeof start.startCheckoutPayment>[0];
      const url = await start.startCheckoutPayment({
        store,
        reservation: {
          id,
          number: `P-${counter}`,
          customerId: CUSTOMER,
          customerEmail: "renter@example.test",
          customerName: "Renter Test",
        },
        lines: [{ productName: "Bike", quantity: 1, subtotal: 125 }] as unknown as Input["lines"],
        totals: {
          subtotal: 125,
          discount: 0,
          deliveryFee: 0,
          deposit: 300,
          total: 125,
          displayMode: "inclusive",
          taxByLineId: new Map(),
        } as unknown as Input["totals"],
        insuranceAmount: 0,
        locale: "fr",
      });
      const [payment] = await paymentsOf(id);
      assert.ok(url && payment?.checkoutSessionId);
      return { id, url, paymentId: payment.id, sessionId: payment.checkoutSessionId };
    };
    const paymentsOf = (reservationId: string) =>
      louezDb.db
        .select()
        .from(louezDb.payments)
        .where(eq(louezDb.payments.reservationId, reservationId));
    const statusOf = async (id: string) =>
      (
        await louezDb.db
          .select({ status: louezDb.reservations.status })
          .from(louezDb.reservations)
          .where(eq(louezDb.reservations.id, id))
      )[0]?.status;
    const activityOf = async (id: string) =>
      (
        await louezDb.db
          .select({ type: louezDb.reservationActivity.activityType })
          .from(louezDb.reservationActivity)
          .where(eq(louezDb.reservationActivity.reservationId, id))
      ).map(({ type }) => type);
    const age = (paymentId: string, ms: number) =>
      louezDb.db
        .update(louezDb.payments)
        .set({ createdAt: new Date(Date.now() - ms) })
        .where(eq(louezDb.payments.id, paymentId));
    const back = (reservationId: string, checkoutSessionId: string) =>
      completion.completeCheckoutPayment({
        source: "return",
        storeId: STORE,
        reservationId,
        checkoutSessionId,
      });

    test("a checkout opens its page on the store's processor, and names the payment to come back with", async () => {
      const { id, url, paymentId, sessionId } = await openCheckout();

      assert.equal(url, `https://mollie.test/pay/${sessionId}`);
      const opened = page(sessionId);
      assert.deepEqual([opened.value, opened.currency], ["125.00", "EUR"]);
      const returned = new URL(opened.redirectUrl);
      assert.equal(returned.searchParams.get("reservation"), id);
      assert.equal(returned.searchParams.get("payment"), paymentId);
      assert.equal(
        opened.webhookUrl,
        `https://app.example.com/api/webhooks/payments/${CONNECTION}`,
      );
      const [payment] = await paymentsOf(id);
      assert.equal(payment?.method, "online");
      assert.equal(payment?.processor, "mollie");
      assert.equal(payment?.status, "pending");
      assert.equal(payment?.stripeAccountId, null);
    });

    test("paid, it is recorded once and confirms the booking, whoever says it first", async () => {
      const { id, sessionId } = await openCheckout();
      page(sessionId).status = "paid";

      const results = await Promise.all([
        back(id, sessionId),
        settle.settleNotifiedSession(CONNECTION, sessionId),
        back(id, sessionId),
      ]);

      assert.equal(results[0].status, "completed");
      const rows = await paymentsOf(id);
      assert.equal(rows.length, 1);
      assert.equal(rows[0]?.status, "completed");
      assert.equal(rows[0]?.amount, "125.00");
      assert.equal(rows[0]?.grossMinor, 12_500);
      assert.equal(rows[0]?.processorPaymentId, sessionId);
      // Nothing is taken at source there: the month end bills the commission.
      assert.equal(rows[0]?.appFeeTotalMinor, null);
      assert.equal(await statusOf(id), "confirmed");
      const activity = await activityOf(id);
      assert.equal(activity.filter((type) => type === "payment_received").length, 1);
      // Over: its processor is not asked again.
      calls = [];
      assert.equal(await settle.settleNotifiedSession(CONNECTION, sessionId), null);
      assert.deepEqual(calls, []);
    });

    test("an open page, or a processor that does not answer, records nothing", async () => {
      const { id, sessionId } = await openCheckout();
      assert.equal((await back(id, sessionId)).status, "not_paid");
      page(sessionId).status = "pending";
      assert.equal((await back(id, sessionId)).status, "processing");
      mollieIs = "down";
      assert.equal((await back(id, sessionId)).status, "processing");
      assert.equal(await statusOf(id), "pending");
      assert.equal((await paymentsOf(id))[0]?.status, "pending");
    });

    test("another store's connection, or a page Louez did not open, is not even read", async () => {
      const { sessionId } = await openCheckout();
      calls = [];
      assert.equal(await settle.settleNotifiedSession(OTHER_CONNECTION, sessionId), null);
      assert.equal(await settle.settleNotifiedSession(CONNECTION, "tr_unknown"), null);
      assert.equal(await settle.settleNotifiedSession("connection_unknown00", sessionId), null);
      assert.deepEqual(calls, []);
    });

    test("a customer who gives up on the page keeps the booking a while, and pays on another", async () => {
      const { id, sessionId } = await openCheckout();
      page(sessionId).status = "canceled";
      assert.equal(await settle.settleNotifiedSession(CONNECTION, sessionId), "closed");
      assert.equal(await statusOf(id), "pending");

      const resumed = await resume.resumeCheckoutPayment({ store, reservationId: id });
      assert.ok(resumed.ok, JSON.stringify(resumed));
      const rows = await paymentsOf(id);
      assert.deepEqual(rows.map(({ status }) => status).sort(), ["cancelled", "pending"]);
      const next = rows.find(({ status }) => status === "pending")?.checkoutSessionId ?? "";
      assert.equal(resumed.url, `https://mollie.test/pay/${next}`);
      page(next).status = "paid";
      assert.equal((await back(id, next)).status, "completed");
      assert.equal(await statusOf(id), "confirmed");
    });

    test("the page still open is handed out again, never doubled", async () => {
      const { id, sessionId, url } = await openCheckout();
      const resumed = await resume.resumeCheckoutPayment({ store, reservationId: id });
      assert.deepEqual(resumed, { ok: true, url });

      const confirmed = await insertReservation("confirmed", "80.00");
      const pay = () =>
        session.createReservationPaymentSessionForCustomer(
          SLUG,
          confirmed,
          CUSTOMER,
          "account_page",
        );
      const first = await pay();
      const second = await pay();
      assert.ok("paymentUrl" in first && "paymentUrl" in second, JSON.stringify([first, second]));
      assert.equal(first.paymentUrl, second.paymentUrl);
      assert.equal((await paymentsOf(confirmed)).length, 1);
      assert.equal((await paymentsOf(id))[0]?.checkoutSessionId, sessionId);
    });

    test("the pass records a payment no one told Louez about", async () => {
      const { id, paymentId, sessionId } = await openCheckout();
      page(sessionId).status = "paid";
      await age(paymentId, 2 * MINUTE);
      await settle.settleProcessorSessions();
      assert.equal(await statusOf(id), "confirmed");
    });

    test("past its lifetime, a page is closed at the processor and its booking cancelled", async () => {
      const closing = await openCheckout();
      page(closing.sessionId).cancelable = true;
      const stuck = await openCheckout();
      await age(closing.paymentId, 40 * MINUTE);
      await age(stuck.paymentId, 40 * MINUTE);

      await settle.settleProcessorSessions();

      assert.equal(page(closing.sessionId).status, "canceled");
      assert.equal(await statusOf(closing.id), "cancelled");
      assert.ok((await activityOf(closing.id)).includes("payment_expired"));
      // Mollie would not close it: it may still be paid, so the booking waits.
      assert.equal(await statusOf(stuck.id), "pending");
      page(stuck.sessionId).status = "expired";
      await settle.settleProcessorSessions();
      assert.equal(await statusOf(stuck.id), "cancelled");
    });

    test("a store that chose another processor since still gets what was paid on the first", async () => {
      const { id, sessionId } = await openCheckout();
      await louezDb.db
        .update(louezDb.stores)
        .set({ paymentProcessor: null })
        .where(eq(louezDb.stores.id, STORE));
      page(sessionId).status = "paid";
      assert.equal(await settle.settleNotifiedSession(CONNECTION, sessionId), "paid");
      assert.equal(await statusOf(id), "confirmed");
      await louezDb.db
        .update(louezDb.stores)
        .set({ paymentProcessor: "mollie" })
        .where(eq(louezDb.stores.id, STORE));
    });

    test("a key the processor refuses is marked, and nothing is lost", async () => {
      const { id, sessionId } = await openCheckout();
      mollieIs = "refusing";
      assert.equal((await back(id, sessionId)).status, "processing");
      const [connection] = await louezDb.db
        .select()
        .from(louezDb.storePaymentConnections)
        .where(eq(louezDb.storePaymentConnections.id, CONNECTION));
      assert.ok(connection?.refusedAt);
      assert.ok(!connection.credentialsEncrypted.includes(API_KEY));
      mollieIs = "up";
      page(sessionId).status = "paid";
      assert.equal((await back(id, sessionId)).status, "completed");
    });

    test("a key this instance can no longer decrypt reads as refused, and records nothing", async () => {
      const { id, sessionId } = await openCheckout();
      page(sessionId).status = "paid";
      const row = eq(louezDb.storePaymentConnections.id, CONNECTION);
      await louezDb.db
        .update(louezDb.storePaymentConnections)
        .set({ credentialsEncrypted: "not.a.secret", refusedAt: null })
        .where(row);
      calls = [];
      assert.equal((await back(id, sessionId)).status, "processing");
      assert.deepEqual(calls, []);
      const [connection] = await louezDb.db
        .select({ refusedAt: louezDb.storePaymentConnections.refusedAt })
        .from(louezDb.storePaymentConnections)
        .where(row);
      assert.ok(connection?.refusedAt);
      await louezDb.db
        .update(louezDb.storePaymentConnections)
        .set({ ...encrypt({ apiKey: API_KEY }), refusedAt: null })
        .where(row);
      assert.equal((await back(id, sessionId)).status, "completed");
    });

    test("before a key goes, its pages are closed; one that cannot be holds it", async () => {
      // What the tests above left open.
      for (const opened of pages.values()) {
        if (opened.status !== "paid") opened.status = "expired";
      }
      assert.deepEqual(await settle.closeProcessorSessions(STORE, "mollie"), { stillOpen: 0 });
      const { id, sessionId } = await openCheckout();
      assert.deepEqual(await settle.closeProcessorSessions(STORE, "mollie"), { stillOpen: 1 });
      page(sessionId).cancelable = true;
      assert.deepEqual(await settle.closeProcessorSessions(STORE, "mollie"), { stillOpen: 0 });
      assert.equal(await statusOf(id), "pending");
    });
  },
);

import assert from "node:assert/strict";
import * as nodeModule from "node:module";
import { after, before, beforeEach, describe, test } from "node:test";

import { and, eq } from "drizzle-orm";

import { depositBalance } from "@louez/api/services/payment-amount";
import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";

import { closeNetworkForSuite } from "@/lib/testing/network-guard";

// A deposit left on the store's own processor, from the page the customer is sent to until it
// is taken or given back. Mollie blocks it on their card; Razorpay takes it, then refunds it;
// Swikly, which takes the deposits of a store with no payment processor, registers their card
// and charges it later. All are fakes that keep their objects in memory, behind `fetch`. The
// database is real.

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

const HOLDING = "store_holding_deposit";
const PAYING = "store_paying_deposit_";
const PROMISING = "store_promising_depos";
const CONNECTIONS = {
  [HOLDING]: "connection_holding_01",
  [PAYING]: "connection_paying_001",
  [PROMISING]: "connection_promising1",
};
type StoreId = keyof typeof CONNECTIONS;
const PROCESSORS = { [HOLDING]: "mollie", [PAYING]: "razorpay", [PROMISING]: "swikly" } as const;
const SWIKLY_ACCOUNT = "a84f6ed1-a668-86e7-9697-01a2a78ecf94";
const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;

interface MolliePayment {
  status: "open" | "authorized" | "paid" | "canceled" | "expired";
  value: string;
  manual: boolean;
  captureBefore: string;
  captures: Array<{ status: string; value: string }>;
}
interface RazorpayLink {
  status: "created" | "paid" | "cancelled";
  amount: number;
  refunds: Array<{ id: string; status: string; amount: number }>;
}
interface SwiklyRequest {
  status: "Pending" | "Accepted" | "Canceled" | "Released" | "Expired";
  amount: number;
  days: [string, string];
  asked: number;
  got: number | null;
  proofs: string[];
}
/** What a processor does of the next call that moves money. */
type Mood = "obeys" | "refuses" | "obeys_silently" | "says_nothing" | "takes_its_time";

describe(
  "deposits on the store's own processor (database)",
  { skip: skipWithoutTestDatabase() },
  () => {
    // No test of this suite reaches a provider: both are fakes.
    closeNetworkForSuite();

    let database: TestDatabase;
    let louezDb: typeof import("@louez/db");
    let pages: typeof import("./deposit-page");
    let holds: typeof import("./deposit-hold");
    let refunds: typeof import("./deposit-refund");
    let settle: typeof import("./settle-processor-deposits");
    let sessions: typeof import("./settle-processor-sessions");
    const realFetch = globalThis.fetch;
    let counter = 0;
    let mood: Mood = "obeys";
    let moved: string[] = [];
    const mollie = new Map<string, MolliePayment>();
    const razorpay = new Map<string, RazorpayLink>();
    const swikly = new Map<string, SwiklyRequest>();

    const paymentOf = (id: string) => mollie.get(id) ?? assert.fail(`No payment ${id}`);
    const linkOf = (id: string) => razorpay.get(id) ?? assert.fail(`No link ${id}`);

    /** Answers a call that moves money, as the processor's mood has it. */
    const act = (call: string, obey: () => void): Response => {
      moved.push(call);
      if (mood === "refuses") return Response.json({}, { status: 422 });
      if (mood === "says_nothing") throw new TypeError("fetch failed");
      if (mood !== "takes_its_time") obey();
      if (mood === "obeys_silently") throw new TypeError("fetch failed");
      return Response.json({});
    };

    const askMollie = (method: string, path: string, body: string): Response => {
      if (path === "/methods") {
        return Response.json({ _embedded: { methods: [{ id: "creditcard" }, { id: "ideal" }] } });
      }
      const [, , id = "", action] = path.split("/");
      if (method === "POST" && !id) {
        const input = JSON.parse(body);
        const created = `tr_${mollie.size + 1}`;
        mollie.set(created, {
          status: "open",
          value: input.amount.value,
          manual: input.captureMode === "manual",
          captureBefore: new Date(Date.now() + 7 * DAY).toISOString(),
          captures: [],
        });
        return askMollie("GET", `/payments/${created}`, "");
      }
      const payment = paymentOf(id);
      if (action === "captures") {
        return act(`capture ${id}`, () => {
          payment.status = "paid";
          payment.captures.push({ status: "succeeded", value: JSON.parse(body).amount.value });
        });
      }
      if (action === "release-authorization") {
        return act(`release ${id}`, () => void (payment.status = "canceled"));
      }
      if (method === "DELETE") payment.status = "canceled";
      const { status, value, captures, captureBefore } = payment;
      return Response.json({
        id,
        status,
        amount: { currency: "EUR", value },
        ...(status === "authorized" ? { captureBefore } : {}),
        _links: status === "open" ? { checkout: { href: `https://mollie.test/pay/${id}` } } : {},
        _embedded: {
          captures: captures.map((capture) => ({
            status: capture.status,
            amount: { currency: "EUR", value: capture.value },
          })),
        },
      });
    };

    const askRazorpay = (method: string, path: string, body: string): Response => {
      const [, resource, id = "", action] = path.split("/");
      if (resource === "payments") {
        const link = linkOf(id.replace("pay_", "plink_"));
        if (action === "refunds") return Response.json({ items: link.refunds });
        return act(`refund ${id}`, () => {
          const { amount } = JSON.parse(body);
          link.refunds.push({
            id: `rfnd_${id}_${link.refunds.length}`,
            status: "processed",
            amount,
          });
        });
      }
      if (method === "POST" && !id) {
        const created = `plink_${razorpay.size + 1}`;
        razorpay.set(created, { status: "created", amount: JSON.parse(body).amount, refunds: [] });
        return askRazorpay("GET", `/payment_links/${created}`, "");
      }
      const link = linkOf(id);
      if (action === "cancel") link.status = "cancelled";
      const paid = link.status === "paid";
      return Response.json({
        id,
        status: link.status,
        amount_paid: paid ? link.amount : 0,
        currency: "INR",
        short_url: `https://razorpay.test/${id}`,
        payments: paid ? [{ payment_id: id.replace("plink_", "pay_"), status: "captured" }] : [],
      });
    };

    const askSwikly = (method: string, path: string, body: string): Response => {
      if (path === "/accounts") {
        return Response.json({ accounts: [{ id: SWIKLY_ACCOUNT, currency: "EUR" }] });
      }
      const [, , , resource, id = "", action] = path.split("/");
      if (resource === "files") return Response.json({ file: { id: `file_${swikly.size}` } });
      const json = body ? JSON.parse(body) : {};
      if (method === "POST" && !id) {
        if (mood === "refuses") return Response.json({ code: "ERR_ACC_QUOTA" }, { status: 400 });
        const created = `request_${swikly.size + 1}`;
        const { amount, startDate, endDate } = json.deposit;
        swikly.set(created, {
          status: "Pending",
          amount,
          days: [startDate, endDate],
          asked: 0,
          got: null,
          proofs: [],
        });
        return askSwikly("GET", `${path}/${created}`, "");
      }
      const request = swikly.get(id) ?? assert.fail(`No request ${id}`);
      if (action === "create_reclaim") {
        return act(`claim ${id}`, () => {
          request.asked = json.amount;
          request.proofs.push(...json.files);
        });
      }
      if (action === "release")
        return act(`release ${id}`, () => void (request.status = "Released"));
      if (action === "cancel") request.status = "Canceled";
      const { status, amount, asked, got } = request;
      return Response.json({
        request: {
          id,
          link: `https://swikly.test/${id}`,
          deposit: {
            id: `deposit_${id}`,
            status,
            amount,
            expirationDate: status === "Pending" ? null : "2031-07-02",
            reclaimSummary: {
              pendingRequestedAmount: got === null ? asked : 0,
              scheduledRequestedAmount: 0,
              reclaimedAmount: got ?? 0,
              irrecoverableAmount: got === null ? 0 : asked - got,
            },
          },
        },
      });
    };

    before(async () => {
      database = await createTestDatabase("processor_deposits");
      louezDb = await import("@louez/db");
      pages = await import("./deposit-page");
      holds = await import("./deposit-hold");
      refunds = await import("./deposit-refund");
      settle = await import("./settle-processor-deposits");
      sessions = await import("./settle-processor-sessions");
      const { encryptCredentials } = await import("./connections");
      globalThis.fetch = async (input, init) => {
        const url = new URL(input instanceof Request ? input.url : input);
        const method = init?.method ?? "GET";
        const body = typeof init?.body === "string" ? init.body : "";
        if (url.host === "api.mollie.com") {
          return askMollie(method, url.pathname.replace("/v2", ""), body);
        }
        if (url.host === "api.razorpay.com") {
          return askRazorpay(method, url.pathname.replace("/v1", ""), body);
        }
        if (url.host === "api.v2.swikly.com") {
          return askSwikly(method, url.pathname.replace("/v1", ""), body);
        }
        return realFetch(input, init);
      };

      for (const [id, processor, currency, credentials] of [
        [HOLDING, "mollie", "EUR", { apiKey: "live_dHar4XY7LxsDOtmnkVtjNVWXLSlXsM" }],
        [
          PAYING,
          "razorpay",
          "INR",
          { keyId: "rzp_live_AbCdEfGh1234", keySecret: "aSecretOfTheKey1" },
        ],
        [
          PROMISING,
          "swikly",
          "EUR",
          { accountId: SWIKLY_ACCOUNT, apiKey: "api-aSecretOfTheKeyOfSwikly" },
        ],
      ] as const) {
        await louezDb.db.insert(louezDb.stores).values({
          id,
          userId: "owner_deposits",
          name: "Deposit shop",
          slug: id.replaceAll("_", "-"),
          settings: { reservationMode: "payment", advanceNoticeMinutes: 0, currency },
          // The last one opens no payment online: only its deposits.
          ...(processor === "swikly"
            ? { depositProcessor: processor }
            : { paymentProcessor: processor }),
        });
        await louezDb.db.insert(louezDb.storePaymentConnections).values({
          id: CONNECTIONS[id],
          storeId: id,
          processor,
          mode: "live",
          keyHint: "…",
          ...encryptCredentials(credentials),
        });
        await louezDb.db.insert(louezDb.customers).values({
          id: `customer_${processor}`,
          storeId: id,
          email: `renter@${processor}.test`,
          firstName: "Renter",
          lastName: "Test",
        });
      }
    });

    after(async () => {
      globalThis.fetch = realFetch;
      await louezDb?.db.$client.end();
      await database?.drop();
    });

    beforeEach(() => {
      mood = "obeys";
      moved = [];
    });

    type Status = "pending" | "confirmed";
    const insertReservation = async (storeId: StoreId, status: Status) => {
      counter += 1;
      const id = `res_deposit_${String(counter).padStart(9, "0")}`;
      await louezDb.db.transaction((tx) =>
        louezDb.insertReservation(tx, {
          id,
          storeId,
          customerId: `customer_${PROCESSORS[storeId]}`,
          number: `D-${counter}`,
          status,
          startDate: new Date("2031-06-10T09:00:00Z"),
          endDate: new Date("2031-06-12T09:00:00Z"),
          subtotalAmount: "125.00",
          depositAmount: "300.00",
          totalAmount: "125.00",
          currency: storeId === PAYING ? "INR" : "EUR",
          source: "online",
        }),
      );
      return id;
    };

    const ask = (storeId: StoreId, id: string) =>
      pages.openDepositPage({
        store: { id: storeId, settings: null },
        processor: PROCESSORS[storeId],
        reservation: { id, number: "D" },
        customer: { email: "renter@example.test", name: "Renter Test", phone: "+33612345678" },
        returnUrlOf: async (paymentId) => `https://shop.example.com/back?payment=${paymentId}`,
        cancelUrl: "https://shop.example.com/authorize-deposit",
        locale: "fr",
      });
    const rowsOf = (id: string) =>
      louezDb.db
        .select()
        .from(louezDb.payments)
        .where(eq(louezDb.payments.reservationId, id))
        .orderBy(louezDb.payments.createdAt, louezDb.payments.type);
    const rowOf = async (id: string, type: string) =>
      (await rowsOf(id)).find((row) => row.type === type) ?? assert.fail(`No ${type} row`);
    const depositOf = async (id: string) => {
      const [row] = await louezDb.db
        .select({
          status: louezDb.reservations.depositStatus,
          until: louezDb.reservations.depositAuthorizationExpiresAt,
        })
        .from(louezDb.reservations)
        .where(eq(louezDb.reservations.id, id));
      return row ?? assert.fail(`No reservation ${id}`);
    };
    const linesOf = async (id: string, type: string) =>
      (
        await louezDb.db
          .select({ metadata: louezDb.reservationActivity.metadata })
          .from(louezDb.reservationActivity)
          .where(
            and(
              eq(louezDb.reservationActivity.reservationId, id),
              eq(
                louezDb.reservationActivity.activityType,
                type as (typeof louezDb.reservationActivity.$inferSelect)["activityType"],
              ),
            ),
          )
      ).map(({ metadata }) => metadata);
    /** As if the row had been written, and last looked at, `ms` ago. */
    const age = (id: string, ms: number, also: object = {}) => {
      const then = new Date(Date.now() - ms);
      return louezDb.db
        .update(louezDb.payments)
        .set({ createdAt: then, updatedAt: then, ...also })
        .where(eq(louezDb.payments.id, id));
    };

    /** A deposit the customer's card holds. */
    const held = async (status: Status = "confirmed") => {
      const id = await insertReservation(HOLDING, status);
      assert.ok((await ask(HOLDING, id)).ok);
      const { id: paymentId, checkoutSessionId } = await rowOf(id, "deposit");
      paymentOf(checkoutSessionId ?? "").status = "authorized";
      assert.equal(await pages.settleReturnedDeposit(HOLDING, id, paymentId), "held");
      return { id, paymentId, page: paymentOf(checkoutSessionId ?? "") };
    };
    const holdOf = async (id: string) =>
      (await holds.readProcessorHold({ storeId: HOLDING, reservationId: id })) ??
      assert.fail("The reservation holds no deposit");
    const capture = async (id: string, amount: string) =>
      holds.captureProcessorHold(await holdOf(id), {
        amount,
        reason: "Broken wheel",
        proof: null,
        userId: "u",
      });

    /** A deposit the customer paid. */
    const paid = async () => {
      const id = await insertReservation(PAYING, "confirmed");
      assert.ok((await ask(PAYING, id)).ok);
      const { id: paymentId, checkoutSessionId } = await rowOf(id, "deposit");
      const link = linkOf(checkoutSessionId ?? "");
      link.status = "paid";
      assert.equal(await pages.settleReturnedDeposit(PAYING, id, paymentId), "paid");
      return { id, paymentId, link };
    };
    /** A deposit the customer's card answers for. */
    const promised = async () => {
      const id = await insertReservation(PROMISING, "confirmed");
      assert.ok((await ask(PROMISING, id)).ok);
      const { id: paymentId, checkoutSessionId } = await rowOf(id, "deposit");
      const request = swikly.get(checkoutSessionId?.split(".")[0] ?? "") ?? assert.fail("None");
      request.status = "Accepted";
      assert.equal(await pages.settleReturnedDeposit(PROMISING, id, paymentId), "held");
      return { id, request };
    };
    const promiseOf = async (id: string) =>
      (await holds.readProcessorHold({ storeId: PROMISING, reservationId: id })) ??
      assert.fail("The reservation holds no deposit");
    const proof = { name: "wheel.jpg", type: "image/jpeg", bytes: new Uint8Array([1, 2, 3]) };
    const keep = async (id: string, amount: string, shown: typeof proof | null = proof) =>
      holds.captureProcessorHold(await promiseOf(id), {
        amount,
        reason: "Broken wheel",
        proof: shown,
        userId: "u",
      });
    const giveBack = (id: string, amount: string) =>
      refunds.giveDepositBack({
        storeId: PAYING,
        storeSettings: null,
        reservationId: id,
        amount,
        notes: null,
        userId: "u",
      });
    const returnableOf = async (id: string) =>
      depositBalance(await rowsOf(id), "INR").returnable / 100;

    describe("blocked on the card", () => {
      test("the page only blocks the amount, and the customer goes back to it", async () => {
        const id = await insertReservation(HOLDING, "confirmed");
        const first = await ask(HOLDING, id);
        assert.deepEqual(await ask(HOLDING, id), first);
        const [row, ...others] = await rowsOf(id);
        assert.equal(others.length, 0);
        assert.deepEqual([row?.type, row?.status, row?.amount], ["deposit", "pending", "300.00"]);
        const page = paymentOf(row?.checkoutSessionId ?? "");
        assert.ok(page.manual);
        assert.equal(page.value, "300.00");
        // Nothing is held yet: the deposit is still to leave.
        assert.equal((await depositOf(id)).status, "pending");
      });

      test("agreed to, it is the reservation's hold, once, whoever says it first", async () => {
        const id = await insertReservation(HOLDING, "confirmed");
        await ask(HOLDING, id);
        const { id: paymentId, checkoutSessionId } = await rowOf(id, "deposit");
        paymentOf(checkoutSessionId ?? "").status = "authorized";
        await Promise.all([
          pages.settleReturnedDeposit(HOLDING, id, paymentId),
          sessions.settleNotifiedSession(CONNECTIONS[HOLDING], checkoutSessionId ?? ""),
          pages.settleReturnedDeposit(HOLDING, id, paymentId),
        ]);
        const row = await rowOf(id, "deposit_hold");
        assert.deepEqual([row.status, row.grossMinor], ["authorized", 30_000]);
        const { status, until } = await depositOf(id);
        assert.equal(status, "authorized");
        assert.ok(until && until.getTime() > Date.now() + 6 * DAY);
        assert.equal((await linesOf(id, "deposit_authorized")).length, 1);
        assert.deepEqual(await ask(HOLDING, id), { ok: false, refusal: "already_left" });
      });

      test("a part is taken for damage, once, and the rest is free", async () => {
        const { id, page } = await held();
        assert.deepEqual(await capture(id, "300.01"), { ok: false, error: "errors.invalidAmount" });
        const taken = await capture(id, "120.00");
        assert.ok(taken.ok);
        assert.deepEqual(page.captures, [{ status: "succeeded", value: "120.00" }]);
        const row = await rowOf(id, "deposit_capture");
        assert.deepEqual([row.amount, row.method, row.notes], ["120.00", "online", "Broken wheel"]);
        assert.equal(row.id, taken.capturePaymentId);
        assert.equal((await rowOf(id, "deposit_hold")).status, "completed");
        assert.equal((await depositOf(id)).status, "captured");
        assert.equal((await linesOf(id, "deposit_captured"))[0]?.capturedAmount, 120);
        assert.equal(await holds.readProcessorHold({ storeId: HOLDING, reservationId: id }), null);
      });

      test("two clicks take it once", async () => {
        const { id, page } = await held();
        const hold = await holdOf(id);
        const input = { amount: "50.00", reason: "Lost lock", proof: null, userId: null };
        const results = await Promise.all([
          holds.captureProcessorHold(hold, input),
          holds.captureProcessorHold(hold, input),
        ]);
        assert.ok(results.some(({ ok }) => ok));
        assert.equal(page.captures.length, 1);
        assert.equal((await rowsOf(id)).filter(({ type }) => type === "deposit_capture").length, 1);
      });

      test("taken with its answer lost, it is recorded as taken", async () => {
        const { id } = await held();
        mood = "obeys_silently";
        assert.ok((await capture(id, "80.00")).ok);
        assert.equal((await rowOf(id, "deposit_capture")).amount, "80.00");
      });

      test("refused, or with no answer, nothing is taken and the hold stays", async () => {
        const { id } = await held();
        for (const [answer, error] of [
          ["refuses", "errors.depositRefusedByProcessor"],
          ["says_nothing", "errors.stripe.captureFailed"],
        ] as const) {
          mood = answer;
          assert.deepEqual(await capture(id, "80.00"), { ok: false, error });
        }
        assert.equal((await depositOf(id)).status, "authorized");
        mood = "obeys";
        assert.ok((await capture(id, "80.00")).ok);
      });

      test("released, the card is free", async () => {
        const { id, page } = await held();
        const released = await holds.releaseProcessorHold(await holdOf(id), { userId: "u" });
        assert.deepEqual(released, { ok: true, amount: 300 });
        assert.equal(page.status, "canceled");
        assert.equal((await rowOf(id, "deposit_hold")).status, "cancelled");
        assert.equal((await depositOf(id)).status, "released");
        assert.equal((await linesOf(id, "deposit_released")).length, 1);
      });

      test("a processor that releases it in its own time is followed to the end", async () => {
        const { id, paymentId, page } = await held();
        mood = "takes_its_time";
        assert.ok((await holds.releaseProcessorHold(await holdOf(id), { userId: "u" })).ok);
        assert.equal((await depositOf(id)).status, "released");
        assert.ok((await rowOf(id, "deposit_hold")).releaseOwedAt);

        page.status = "canceled";
        await age(paymentId, 11 * MINUTE);
        await settle.settleProcessorDeposits();
        const row = await rowOf(id, "deposit_hold");
        assert.deepEqual([row.status, row.releaseOwedAt], ["cancelled", null]);
        assert.equal((await linesOf(id, "deposit_released")).length, 1);
      });

      test("past its date, it is read, and is over when the processor says so", async () => {
        const { id, paymentId, page } = await held();
        const past = { authorizationExpiresAt: new Date(Date.now() - MINUTE) };
        await age(paymentId, 11 * MINUTE, past);
        await settle.settleProcessorDeposits();
        assert.equal((await rowOf(id, "deposit_hold")).status, "authorized");
        page.status = "expired";
        await age(paymentId, 11 * MINUTE, past);
        await settle.settleProcessorDeposits();
        assert.equal((await rowOf(id, "deposit_hold")).status, "cancelled");
        assert.equal((await depositOf(id)).status, "released");
      });

      test("one agreed to on a booking called off since is given up", async () => {
        const id = await insertReservation(HOLDING, "confirmed");
        await ask(HOLDING, id);
        const { id: paymentId, checkoutSessionId } = await rowOf(id, "deposit");
        await louezDb.db
          .update(louezDb.reservations)
          .set({ status: "cancelled" })
          .where(eq(louezDb.reservations.id, id));
        const page = paymentOf(checkoutSessionId ?? "");
        page.status = "authorized";
        await pages.settleReturnedDeposit(HOLDING, id, paymentId);
        assert.notEqual((await depositOf(id)).status, "authorized");
        await age(paymentId, 11 * MINUTE);
        await settle.settleProcessorDeposits();
        assert.equal(page.status, "canceled");
        assert.equal((await rowOf(id, "deposit_hold")).status, "cancelled");
        assert.deepEqual(await ask(HOLDING, id), { ok: false, refusal: "not_due" });
      });

      test("a customer who never comes back is found, and an old page is closed", async () => {
        const found = await insertReservation(HOLDING, "confirmed");
        await ask(HOLDING, found);
        const seen = await rowOf(found, "deposit");
        paymentOf(seen.checkoutSessionId ?? "").status = "authorized";
        await age(seen.id, 2 * MINUTE);
        const left = await insertReservation(HOLDING, "confirmed");
        await ask(HOLDING, left);
        const old = await rowOf(left, "deposit");
        await age(old.id, 40 * MINUTE);

        await settle.settleProcessorDeposits();
        assert.equal((await depositOf(found)).status, "authorized");
        assert.equal(paymentOf(old.checkoutSessionId ?? "").status, "canceled");
        assert.equal((await rowOf(left, "deposit")).status, "cancelled");
        // The booking stays: only its deposit is still to leave.
        assert.ok((await ask(HOLDING, left)).ok);
      });

      test("the key stays while a card holds a deposit", async () => {
        const { id } = await held();
        const before = (await sessions.closeProcessorSessions(HOLDING, "mollie")).stillOpen;
        await holds.releaseProcessorHold(await holdOf(id), { userId: null });
        const { stillOpen } = await sessions.closeProcessorSessions(HOLDING, "mollie");
        assert.equal(stillOpen, before - 1);
      });
    });

    describe("paid, then given back", () => {
      test("the deposit is received, and a part already received is not asked again", async () => {
        const { id } = await paid();
        const row = await rowOf(id, "deposit");
        assert.deepEqual([row.status, row.amount, row.method], ["completed", "300.00", "online"]);
        assert.equal(await returnableOf(id), 300);
        assert.equal((await linesOf(id, "payment_received"))[0]?.type, "deposit");
        assert.deepEqual(await ask(PAYING, id), { ok: false, refusal: "already_left" });

        const part = await insertReservation(PAYING, "confirmed");
        await louezDb.db.insert(louezDb.payments).values({
          id: `cash_${part}`.slice(0, 21),
          reservationId: part,
          amount: "100.00",
          type: "deposit",
          method: "cash",
          status: "completed",
          currency: "INR",
        });
        await ask(PAYING, part);
        const asked = (await rowsOf(part)).find(({ method }) => method === "online");
        assert.equal(asked?.amount, "200.00");
      });

      test("it goes back in parts, never more than was left", async () => {
        const { id, link } = await paid();
        assert.equal((await giveBack(id, "120.00")).state, "given");
        assert.equal(await returnableOf(id), 180);
        await assert.rejects(giveBack(id, "180.01"), /exceeds returnable deposit/);
        assert.equal((await giveBack(id, "180.00")).state, "given");
        assert.equal(await returnableOf(id), 0);
        assert.deepEqual(
          link.refunds.map(({ amount }) => amount),
          [12_000, 18_000],
        );
        const back = (await rowsOf(id)).filter(({ type }) => type === "deposit_return");
        assert.ok(
          back.every(
            ({ status, processorPaymentId }) => status === "completed" && processorPaymentId,
          ),
        );
      });

      test("two clicks give it back once", async () => {
        const { id, link } = await paid();
        const results = await Promise.allSettled([giveBack(id, "300.00"), giveBack(id, "300.00")]);
        assert.equal(results.filter(({ status }) => status === "fulfilled").length, 1);
        assert.equal(link.refunds.length, 1);
      });

      test("two equal parts are two refunds", async () => {
        const { id, link } = await paid();
        const results = await Promise.all([giveBack(id, "100.00"), giveBack(id, "100.00")]);
        assert.deepEqual(
          results.map(({ state }) => state),
          ["given", "given"],
        );
        assert.equal(link.refunds.length, 2);
        const ids = (await rowsOf(id)).flatMap((row) =>
          row.type === "deposit_return" ? [row.processorPaymentId] : [],
        );
        assert.equal(new Set(ids).size, 2);
      });

      test("refused, the deposit is still there to give back", async () => {
        const { id } = await paid();
        mood = "refuses";
        assert.equal((await giveBack(id, "300.00")).state, "failed");
        assert.equal(await returnableOf(id), 300);
        mood = "obeys";
        assert.equal((await giveBack(id, "300.00")).state, "given");
      });

      test("made with its answer lost, it is found and never asked twice", async () => {
        const { id, link } = await paid();
        mood = "obeys_silently";
        assert.equal((await giveBack(id, "300.00")).state, "given");
        assert.equal(link.refunds.length, 1);
      });

      test("with no trace of it, it is waited for, then given up", async () => {
        const { id, link } = await paid();
        mood = "says_nothing";
        const { state, paymentId } = await giveBack(id, "300.00");
        assert.equal(state, "pending");
        // It may still be made: the money is not offered again meanwhile.
        assert.equal(await returnableOf(id), 0);
        await age(paymentId, 2 * MINUTE);
        await settle.settleProcessorDeposits();
        assert.equal((await rowOf(id, "deposit_return")).status, "pending");
        await age(paymentId, 11 * MINUTE);
        await settle.settleProcessorDeposits();
        assert.equal((await rowOf(id, "deposit_return")).status, "failed");
        assert.equal(await returnableOf(id), 300);
        assert.equal(link.refunds.length, 0);
        assert.equal(moved.filter((call) => call.startsWith("refund")).length, 1);
      });

      test("one the processor still works on ends as it says", async () => {
        for (const [end, left] of [
          ["processed", 0],
          ["failed", 300],
        ] as const) {
          const { id, link } = await paid();
          mood = "takes_its_time";
          link.refunds.push({ id: `rfnd_slow_${id}`, status: "pending", amount: 30_000 });
          const { state, paymentId } = await giveBack(id, "300.00");
          assert.equal(state, "pending");
          assert.equal(await returnableOf(id), 0);
          for (const refund of link.refunds) refund.status = end;
          await age(paymentId, 2 * MINUTE);
          await settle.settleProcessorDeposits();
          assert.equal(await returnableOf(id), left);
        }
      });
    });

    describe("promised by the customer's card, and charged later", () => {
      test("the card answers for the rental's days, and is released without a charge", async () => {
        const { id, request } = await promised();
        assert.deepEqual(request.days, ["2031-06-10", "2031-06-12"]);
        const { status, until } = await depositOf(id);
        assert.equal(status, "authorized");
        assert.equal(until?.toISOString(), "2031-07-02T21:59:59.000Z");
        const released = await holds.releaseProcessorHold(await promiseOf(id), { userId: "u" });
        assert.ok(released.ok);
        assert.equal(request.status, "Released");
        assert.equal((await depositOf(id)).status, "released");
      });

      test("a page the service refuses is noted for the store, until it opens one", async () => {
        const id = await insertReservation(PROMISING, "confirmed");
        const refusedAt = async () => {
          const [row] = await louezDb.db
            .select()
            .from(louezDb.storePaymentConnections)
            .where(eq(louezDb.storePaymentConnections.id, CONNECTIONS[PROMISING]));
          // The key itself is good.
          assert.equal(row?.refusedAt, null);
          return row.pageRefusedAt;
        };
        mood = "refuses";
        await assert.rejects(ask(PROMISING, id), /400 ERR_ACC_QUOTA/);
        assert.ok(await refusedAt());
        assert.deepEqual(await rowsOf(id), []);
        mood = "obeys";
        assert.ok((await ask(PROMISING, id)).ok);
        assert.equal(await refusedAt(), null);
      });

      test("nothing is asked without a proof", async () => {
        const { id } = await promised();
        assert.deepEqual(await keep(id, "120.00", null), {
          ok: false,
          error: "errors.proofRequired",
        });
        assert.deepEqual(moved, []);
        assert.equal((await depositOf(id)).status, "authorized");
      });

      test("what is kept is on its way until the card was charged, then is what it paid", async () => {
        const { id, request } = await promised();
        const taken = await keep(id, "120.00");
        // No invoice yet: the money may not come.
        assert.deepEqual(taken, { ok: true, capturePaymentId: null, amountCapturedMinor: 12_000 });
        assert.equal(request.proofs.length, 1);
        const pending = await rowOf(id, "deposit_capture");
        assert.deepEqual(
          [pending.status, pending.amount, pending.paidAt],
          ["pending", "120.00", null],
        );
        assert.equal((await depositOf(id)).status, "captured");

        await age(pending.id, 2 * 60 * MINUTE);
        await settle.settleProcessorDeposits();
        assert.equal((await rowOf(id, "deposit_capture")).status, "pending");

        request.got = 9_000;
        await age(pending.id, 2 * 60 * MINUTE);
        await settle.settleProcessorDeposits();
        const done = await rowOf(id, "deposit_capture");
        assert.deepEqual(
          [done.status, done.amount, done.grossMinor],
          ["completed", "90.00", 9_000],
        );
        assert.ok(done.paidAt);
        assert.equal((await rowOf(id, "deposit_hold")).capturedAmount, "90.00");
        assert.equal((await linesOf(id, "payment_received"))[0]?.asked, 120);
      });

      test("a card that gives nothing leaves a capture that failed", async () => {
        const { id, request } = await promised();
        assert.ok((await keep(id, "120.00")).ok);
        request.got = 0;
        const { id: captureId } = await rowOf(id, "deposit_capture");
        await age(captureId, 2 * 60 * MINUTE);
        await settle.settleProcessorDeposits();
        const failed = await rowOf(id, "deposit_capture");
        assert.deepEqual([failed.status, failed.amount], ["failed", "120.00"]);
        assert.equal((await depositOf(id)).status, "released");
      });

      test("the key stays while something is still being charged", async () => {
        // What the tests above left on their cards.
        const others = await settle.closeProcessorDeposits(PROMISING, "swikly");
        const { id, request } = await promised();
        assert.ok((await keep(id, "50.00")).ok);
        assert.equal(await settle.closeProcessorDeposits(PROMISING, "swikly"), others + 1);
        request.got = 5_000;
        const { id: captureId } = await rowOf(id, "deposit_capture");
        await age(captureId, 2 * 60 * MINUTE);
        await settle.settleProcessorDeposits();
        assert.equal(await settle.closeProcessorDeposits(PROMISING, "swikly"), others);
      });
    });
  },
);

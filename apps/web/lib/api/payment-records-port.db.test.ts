import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import * as nodeModule from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { after, before, describe, test } from "node:test";

import { and, eq } from "drizzle-orm";

import { createMemoryStorage } from "@louez/api/platform/memory-storage";
import { createTestNewStores } from "@louez/api/platform/test-new-stores";
import { createTestUrls } from "@louez/api/platform/test-urls";
import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";

// A payment recorded by an API key, through the real procedure, the app's
// real writer and its billing facts (`paymentRecordsPort`,
// lib/reservations/payment-billing-facts.ts), on a migrated database: the
// facts the row takes are computed under the reservation's lock, bound with
// the preview, and written as they were bound. A reservation whose totals
// change between the preview and the call that carries it out makes other
// facts, and the call is refused through the person's approval it presents
// (`money` is live: an API key's payment needs one).

// A dashboard session, read from a test header: Better Auth stays out.
const SESSION_HEADER = "x-test-session-user";
const directory = mkdtempSync(join(tmpdir(), "louez-payment-port-"));
const authStubPath = join(directory, "auth.mjs");
writeFileSync(
  authStubPath,
  `export const auth = {};
export const mcpOAuth = null;
export const authInstance = {
  api: {
    getSession: async ({ headers }) => {
      const id = headers.get(${JSON.stringify(SESSION_HEADER)});
      return id ? { user: { id, email: id + "@port.test" } } : null;
    },
  },
};`,
);
after(() => rmSync(directory, { recursive: true }));

Reflect.get(
  nodeModule,
  "registerHooks",
)({
  resolve(
    specifier: string,
    context: unknown,
    next: (specifier: string, context: unknown) => unknown,
  ) {
    if (specifier === "server-only") return { url: "node:module", shortCircuit: true };
    if (specifier === "@louez/auth") {
      return { url: pathToFileURL(authStubPath).href, shortCircuit: true };
    }
    return next(specifier, context);
  },
});

process.env.LOUEZ_BILLING = "cloud";
process.env.BILLING_SERVICE_URL = "http://localhost:3100";

const STORE = "store_payment_port";
const OWNER = "user_payment_port";
const SETTINGS = {
  reservationMode: "payment",
  minRentalMinutes: 60,
  maxRentalMinutes: null,
  advanceNoticeMinutes: 0,
  turnoverBufferMinutes: 0,
  currency: "EUR",
} as const;

type Call = (input: object, confirmation?: string) => Promise<unknown>;

describe(
  "a recorded payment's billing facts, bound (database)",
  { skip: skipWithoutTestDatabase() },
  () => {
    let database: TestDatabase;
    let louezDb: typeof import("@louez/db");
    let record: Call;
    let remove: Call;
    let decide: (id: string) => Promise<void>;
    let counter = 0;
    /** The outbox rows the procedure dispatched once committed. */
    const dispatched: string[] = [];

    before(async () => {
      database = await createTestDatabase("payment_records_port");
      louezDb = await import("@louez/db");
      const { paymentRecordsPort } = await import("@/lib/api/payment-records-port");
      // packages/api is ES modules: its router needs the CommonJS packages' names by hand.
      await import("@louez/mcp/testing/cjs-named-exports");
      const { appRouter } = await import("@louez/api/router");
      const { STORE_HEADER } = await import("@louez/api/platform/procedures");
      const { createApiKey } = await import("@louez/api/services");
      const { createRouterClient } = await import("@orpc/server");

      const ports = {
        planFeatures: async () => ({ apiAccess: true }),
        runReservationEffects: async () => {},
        insurance: { createContract: async () => null, cancelContract: async () => {} },
        newStores: createTestNewStores(),
        dispatchEffects: (ids: readonly string[]) => {
          dispatched.push(...ids);
        },
        storage: createMemoryStorage(),
        urls: createTestUrls(),
        afterCommit: () => {},
        paymentRecords: paymentRecordsPort,
      };

      await louezDb.db.insert(louezDb.users).values({ id: OWNER, email: "owner@port.test" });
      await louezDb.db.insert(louezDb.stores).values({
        id: STORE,
        userId: OWNER,
        name: "Payment port",
        slug: "payment-port",
        settings: SETTINGS,
      });
      await louezDb.db
        .insert(louezDb.storeMembers)
        .values({ storeId: STORE, userId: OWNER, role: "owner" });
      const key = await createApiKey({
        db: louezDb.db,
        storeId: STORE,
        userId: OWNER,
        name: "Payments agent",
        permissions: {
          reservations: "read",
          products: "read",
          customers: "read",
          categories: "read",
          payments: "write",
          analytics: "read",
          settings: "read",
        },
      });

      record = (input, confirmation) =>
        createRouterClient(appRouter.dashboard.payments, {
          context: {
            headers: new Headers({
              authorization: `Bearer ${key.key}`,
              ...(confirmation ? { "louez-confirmation": confirmation } : {}),
            }),
            transport: "openapi" as const,
            ports,
            receipt: {},
          },
          path: ["dashboard", "payments"],
        }).record(input as never);
      remove = (input, confirmation) =>
        createRouterClient(appRouter.dashboard.payments, {
          context: {
            headers: new Headers({
              authorization: `Bearer ${key.key}`,
              ...(confirmation ? { "louez-confirmation": confirmation } : {}),
            }),
            transport: "openapi" as const,
            ports,
            receipt: {},
          },
          path: ["dashboard", "payments"],
        }).delete(input as never);
      const handoffs = createRouterClient(appRouter.dashboard.handoffs, {
        context: {
          headers: new Headers({ [SESSION_HEADER]: OWNER, [STORE_HEADER]: STORE }),
          transport: "rpc" as const,
          ports,
          receipt: {},
        },
        path: ["dashboard", "handoffs"],
      });
      decide = async (id) => {
        const [row] = await louezDb.db
          .select()
          .from(louezDb.apiHandoffs)
          .where(eq(louezDb.apiHandoffs.id, id));
        assert.ok(row);
        await handoffs.decide({
          id,
          decision: "approve",
          revision: row.revision,
          shown: row.bindingHash ?? "",
          acknowledged: true,
        } as never);
      };
    });

    after(async () => {
      await louezDb?.db.$client.end();
      await database?.drop();
    });

    /** €98.00 tax included, without insurance: the reviewer's reservation. */
    async function reservation(): Promise<string> {
      const id = `res_port_${++counter}`;
      await louezDb.db.insert(louezDb.reservations).values({
        id,
        storeId: STORE,
        customerId: "customer",
        number: id,
        status: "confirmed",
        startDate: new Date("2027-03-01T09:00:00Z"),
        endDate: new Date("2027-03-03T09:00:00Z"),
        subtotalAmount: "98.00",
        depositAmount: "0.00",
        totalAmount: "98.00",
        currency: "EUR",
      });
      await louezDb.db.insert(louezDb.reservationItems).values({
        reservationId: id,
        productId: null,
        quantity: 1,
        unitPrice: "98.00",
        depositPerUnit: "0.00",
        totalPrice: "98.00",
        productSnapshot: { name: "Bike", description: null, images: [] },
      });
      return id;
    }

    /** The reservation's total becomes €200.00, €40.00 of it insurance: status, currency and taxes unchanged. */
    const insure = (id: string) =>
      louezDb.db
        .update(louezDb.reservations)
        .set({ totalAmount: "200.00", subtotalAmount: "160.00", tulipInsuranceAmount: "40.00" })
        .where(eq(louezDb.reservations.id, id));

    const rowsOf = (id: string) =>
      louezDb.db
        .select({
          amount: louezDb.payments.amount,
          currency: louezDb.payments.currency,
          grossMinor: louezDb.payments.grossMinor,
          insuranceShareMinor: louezDb.payments.insuranceShareMinor,
        })
        .from(louezDb.payments)
        .where(eq(louezDb.payments.reservationId, id));

    const codeOf = async (call: Promise<unknown>) => {
      try {
        await call;
      } catch (error) {
        const data = (error as { data?: { code?: string; details?: Record<string, unknown> } })
          .data;
        return { code: data?.code, details: data?.details ?? {} };
      }
      return { code: "OK", details: {} };
    };

    const rental = (reservationId: string) => ({
      reservationId,
      type: "rental",
      amount: "120.00",
      method: "cash",
    });

    /** Carries out the agent's call through the person's approval. */
    async function approved(call: Call, input: object) {
      const asked = await codeOf(call(input));
      assert.equal(asked.code, "APPROVAL_REQUIRED");
      const approval = String(asked.details.confirmationToken);
      await decide(approval);
      assert.equal(await codeOf(call(input, approval)).then((r) => r.code), "OK");
    }

    /** A Checkout Session of the rental, open: its payment row `pending`. */
    async function openRentalSession(reservationId: string) {
      const id = `pay_open_${++counter}`;
      await louezDb.db.insert(louezDb.payments).values({
        id,
        reservationId,
        amount: "98.00",
        type: "rental",
        method: "stripe",
        status: "pending",
        stripeCheckoutSessionId: `cs_${id}`,
        origin: "customer_session",
        currency: "EUR",
      });
      return id;
    }

    const sessionExpiriesOf = (reservationId: string) =>
      louezDb.db
        .select({ id: louezDb.apiEffects.id, payload: louezDb.apiEffects.payload })
        .from(louezDb.apiEffects)
        .where(eq(louezDb.apiEffects.reservationId, reservationId));

    test("a rental payment recorded expires the rental's open sessions, dispatched once committed; a deposit queues none", async () => {
      const rentalPaid = await reservation();
      const depositPaid = await reservation();
      const open = await openRentalSession(rentalPaid);
      await openRentalSession(depositPaid);

      await approved(record, { ...rental(rentalPaid), amount: "20.00" });
      await approved(record, { ...rental(depositPaid), type: "deposit", amount: "20.00" });

      const queued = await sessionExpiriesOf(rentalPaid);
      assert.deepEqual(
        queued.map((row) => row.payload),
        [{ reservationId: rentalPaid, paymentIds: [open] }],
      );
      assert.ok(dispatched.includes(String(queued[0]?.id)), "dispatched once committed");
      assert.deepEqual(await sessionExpiriesOf(depositPaid), []);
    });

    test("a refund given by hand deleted expires the rental's open sessions; a payment deleted queues none", async () => {
      const refundDeleted = await reservation();
      const paymentDeleted = await reservation();
      const rows = [refundDeleted, paymentDeleted].map((reservationId) => ({
        paid: `pay_cash_${++counter}`,
        refund: `pay_back_${++counter}`,
        reservationId,
      }));
      for (const { paid, refund, reservationId } of rows) {
        await louezDb.db.insert(louezDb.payments).values([
          {
            id: paid,
            reservationId,
            amount: "98.00",
            type: "rental",
            method: "cash",
            status: "completed",
            currency: "EUR",
          },
          {
            id: refund,
            reservationId,
            amount: "20.00",
            type: "rental",
            method: "cash",
            status: "completed",
            refundOfPaymentId: paid,
            currency: "EUR",
          },
        ]);
      }
      const open = await openRentalSession(refundDeleted);
      await openRentalSession(paymentDeleted);

      await approved(remove, { paymentId: rows[0]?.refund });
      await approved(remove, { paymentId: rows[1]?.paid });

      const queued = await sessionExpiriesOf(refundDeleted);
      assert.deepEqual(
        queued.map((row) => row.payload),
        [{ reservationId: refundDeleted, paymentIds: [open] }],
      );
      assert.ok(dispatched.includes(String(queued[0]?.id)), "dispatched once committed");
      assert.deepEqual(await sessionExpiriesOf(paymentDeleted), []);
    });

    /** Its late returns charged `amount`, still owed. */
    async function lateReservation(amount: string) {
      const id = await reservation();
      const at = new Date("2027-03-04T09:00:00Z");
      await louezDb.db.insert(louezDb.reservationLateFees).values({
        storeId: STORE,
        reservationId: id,
        dueAt: at,
        returnedAt: at,
        computedAmount: amount,
        amount,
      });
      return id;
    }
    const lateFeeOf = (reservationId: string, amount: string, extra: object = {}) => ({
      reservationId,
      type: "late_fee",
      amount,
      method: "cash",
      ...extra,
    });
    const deposit = async (reservationId: string, amount: string) => {
      const id = `pay_dep_${++counter}`;
      await louezDb.db.insert(louezDb.payments).values({
        id,
        reservationId,
        amount,
        type: "deposit",
        method: "check",
        status: "completed",
        currency: "EUR",
      });
      return id;
    };
    const lateFeeRows = (reservationId: string) =>
      louezDb.db
        .select({
          amount: louezDb.payments.amount,
          method: louezDb.payments.method,
          source: louezDb.payments.retainedFromPaymentId,
          insuranceShareMinor: louezDb.payments.insuranceShareMinor,
        })
        .from(louezDb.payments)
        .where(
          and(
            eq(louezDb.payments.reservationId, reservationId),
            eq(louezDb.payments.type, "late_fee"),
          ),
        );

    test("a late fee payment is at most what is owed for it, and closes its open link", async () => {
      const id = await lateReservation("30.00");
      const above = await codeOf(record(lateFeeOf(id, "30.01")));
      assert.equal(above.code, "PAYMENT_EXCEEDS_LATE_FEE");
      const open = `pay_link_${++counter}`;
      await louezDb.db.insert(louezDb.payments).values({
        id: open,
        reservationId: id,
        amount: "30.00",
        type: "late_fee",
        method: "stripe",
        status: "pending",
        stripeCheckoutSessionId: `cs_${open}`,
        origin: "payment_request",
        currency: "EUR",
      });

      await approved(record, lateFeeOf(id, "30.00"));

      assert.deepEqual(
        (await sessionExpiriesOf(id)).map((row) => row.payload),
        [{ reservationId: id, paymentIds: [open] }],
      );
      assert.equal((await codeOf(record(lateFeeOf(id, "0.01")))).code, "PAYMENT_EXCEEDS_LATE_FEE");
      // Without a late return, there is nothing to pay.
      const onTime = await reservation();
      assert.equal(
        (await codeOf(record(lateFeeOf(onTime, "5.00")))).code,
        "PAYMENT_EXCEEDS_LATE_FEE",
      );
    });

    test("a refund of late fees deleted closes the link that asked for them again, and leaves the rental's session", async () => {
      const id = await lateReservation("30.00");
      const paid = `pay_late_${++counter}`;
      const refund = `pay_late_back_${counter}`;
      const open = `pay_link_${counter}`;
      const requestId = `req_${counter}`;
      const row = { reservationId: id, type: "late_fee", currency: "EUR" } as const;
      await louezDb.db.insert(louezDb.payments).values([
        { ...row, id: paid, amount: "30.00", method: "cash", status: "completed" },
        {
          ...row,
          id: refund,
          type: "rental",
          amount: "30.00",
          method: "cash",
          status: "completed",
          refundOfPaymentId: paid,
        },
        {
          ...row,
          id: open,
          amount: "30.00",
          method: "stripe",
          status: "pending",
          stripeCheckoutSessionId: `cs_${open}`,
          origin: "payment_request",
          paymentRequestId: requestId,
        },
      ]);
      await louezDb.db.insert(louezDb.paymentRequests).values({
        id: requestId,
        storeId: STORE,
        reservationId: id,
        token: `token_${requestId}`,
        amount: "30.00",
        description: "Late fees",
        type: "late_fee",
        expiresAt: new Date(Date.now() + 86_400_000),
      });
      await openRentalSession(id);

      await approved(remove, { paymentId: refund });

      const queued = await sessionExpiriesOf(id);
      assert.deepEqual(
        queued.map((effect) => effect.payload),
        [{ reservationId: id, paymentIds: [open] }],
      );
      assert.ok(dispatched.includes(String(queued[0]?.id)), "dispatched once committed");
      const [link] = await louezDb.db
        .select({ status: louezDb.paymentRequests.status })
        .from(louezDb.paymentRequests)
        .where(eq(louezDb.paymentRequests.id, requestId));
      assert.equal(link?.status, "cancelled");
      assert.equal((await codeOf(record(lateFeeOf(id, "0.01")))).code, "PAYMENT_EXCEEDS_LATE_FEE");
    });

    test("kept from the deposit held, by cash or cheque: no money comes in, and the deposit gives back the rest", async () => {
      const id = await lateReservation("30.00");
      const kept = { fromDeposit: true, method: "other" };
      assert.equal(
        (await codeOf(record(lateFeeOf(id, "30.00", kept)))).code,
        "PAYMENT_EXCEEDS_DEPOSIT_HELD",
      );
      const held = await deposit(id, "20.00");
      assert.equal(
        (await codeOf(record(lateFeeOf(id, "30.00", kept)))).code,
        "PAYMENT_EXCEEDS_DEPOSIT_HELD",
      );
      await approved(record, lateFeeOf(id, "15.00", kept));
      assert.deepEqual(await lateFeeRows(id), [
        { amount: "15.00", method: "other", source: held, insuranceShareMinor: 0 },
      ]);
      const { readDepositBalance } = await import("@louez/api/services/deposit-returns");
      assert.equal((await readDepositBalance(louezDb.db, { id, currency: "EUR" })).returnable, 500);
      // The deposit cannot be deleted from under the fee kept from it.
      assert.equal((await codeOf(remove({ paymentId: held }))).code, "PAYMENT_KEEPS_LATE_FEE");
    });

    test("kept from a deposit received in several payments: a row for each, none above what it holds", async () => {
      const id = await lateReservation("70.00");
      const cash = await deposit(id, "50.00");
      const cheque = await deposit(id, "30.00");
      const kept = { fromDeposit: true, method: "other" };
      await approved(record, lateFeeOf(id, "60.00", kept));
      const bySource = async () =>
        Object.fromEntries((await lateFeeRows(id)).map((row) => [row.source, row.amount]));
      assert.deepEqual(await bySource(), { [cash]: "50.00", [cheque]: "10.00" });
      const facts = await louezDb.db
        .select({
          amount: louezDb.payments.amount,
          grossMinor: louezDb.payments.grossMinor,
        })
        .from(louezDb.payments)
        .where(and(eq(louezDb.payments.reservationId, id), eq(louezDb.payments.type, "late_fee")));
      for (const { amount, grossMinor } of facts) {
        assert.equal(grossMinor, Math.round(Number(amount) * 100));
      }
      const { readDepositBalance } = await import("@louez/api/services/deposit-returns");
      assert.equal(
        (await readDepositBalance(louezDb.db, { id, currency: "EUR" })).returnable,
        2_000,
      );
      // What is left is the second payment's, and no more.
      await approved(record, lateFeeOf(id, "10.00", kept));
      const [first, second, third] = await lateFeeRows(id);
      const ofCheque = [first, second, third].filter((row) => row?.source === cheque);
      assert.deepEqual(
        ofCheque.map((row) => row?.amount),
        ["10.00", "10.00"],
      );
    });

    test("a payment invoiced is not deleted, by a key as by the dashboard: refunded, its credit note corrects it", async () => {
      const id = await lateReservation("30.00");
      const held = await deposit(id, "50.00");
      const kept = { fromDeposit: true, method: "other" };
      await approved(record, lateFeeOf(id, "30.00", kept));
      const [fee] = await louezDb.db
        .select({ id: louezDb.payments.id })
        .from(louezDb.payments)
        .where(eq(louezDb.payments.retainedFromPaymentId, held));
      assert.ok(fee);
      const invoice = (paymentId: string) =>
        louezDb.db
          .insert(louezDb.invoicePayments)
          .values({ id: `ip_${++counter}`, invoiceId: `inv_${counter}`, paymentId });
      await invoice(fee.id);

      const refused = await codeOf(remove({ paymentId: fee.id }));
      assert.equal(refused.code, "PAYMENT_INVOICED");
      assert.equal((await lateFeeRows(id)).length, 1, "the fee stays, billed once");
      const writes = await import("@/lib/reservations/dashboard-payment-writes");
      assert.deepEqual(
        await writes.deleteRecordedPayment({
          paymentId: fee.id,
          reservationId: id,
          storeId: STORE,
        }),
        { error: "errors.paymentInvoiced" },
      );
      // So for any other payment: a rental paid in cash and invoiced.
      const paid = `pay_cash_${++counter}`;
      await louezDb.db.insert(louezDb.payments).values({
        id: paid,
        reservationId: id,
        amount: "20.00",
        type: "rental",
        method: "cash",
        status: "completed",
        currency: "EUR",
      });
      await invoice(paid);
      assert.equal((await codeOf(remove({ paymentId: paid }))).code, "PAYMENT_INVOICED");
    });

    test("two payments of the same late fee approved at once: the second is refused", async () => {
      const id = await lateReservation("30.00");
      const asked = await Promise.all(
        ["30.00", "20.00"].map((amount) => codeOf(record(lateFeeOf(id, amount)))),
      );
      const approvals = asked.map((answer) => String(answer.details.confirmationToken));
      for (const approval of approvals) await decide(approval);
      const results = await Promise.all(
        ["30.00", "20.00"].map((amount, index) =>
          codeOf(record(lateFeeOf(id, amount), approvals[index])),
        ),
      );
      assert.equal(results.filter((result) => result.code === "OK").length, 1);
      assert.equal((await lateFeeRows(id)).length, 1);
    });

    test("an archived reservation takes no late fee payment", async () => {
      const id = await lateReservation("30.00");
      await louezDb.db
        .update(louezDb.reservations)
        .set({ archivedAt: new Date() })
        .where(eq(louezDb.reservations.id, id));
      assert.equal((await codeOf(record(lateFeeOf(id, "30.00")))).code, "RESERVATION_ARCHIVED");
    });

    test("unchanged, the row takes the facts bound with the preview", async () => {
      const id = await reservation();
      const asked = await codeOf(record(rental(id)));
      assert.equal(asked.code, "APPROVAL_REQUIRED");
      const approval = String(asked.details.confirmationToken);
      await decide(approval);
      assert.equal(await codeOf(record(rental(id), approval)).then((r) => r.code), "OK");
      assert.deepEqual(await rowsOf(id), [
        { amount: "120.00", currency: "EUR", grossMinor: 12000, insuranceShareMinor: 0 },
      ]);
    });

    test("an approval: the reservation insured since the person approved, the call is refused, nothing is written, and the approval ends as state_changed", async () => {
      const id = await reservation();
      const asked = await codeOf(record(rental(id)));
      assert.equal(asked.code, "APPROVAL_REQUIRED");
      const approval = String(asked.details.confirmationToken);
      await decide(approval);
      await insure(id);
      const presented = await codeOf(record(rental(id), approval));
      assert.equal(presented.code, "APPROVAL_INVALID");
      assert.deepEqual(presented.details, { reason: "state_changed" });
      assert.deepEqual(await rowsOf(id), []);
      const [row] = await louezDb.db
        .select({
          status: louezDb.apiHandoffs.status,
          failureCode: louezDb.apiHandoffs.failureCode,
        })
        .from(louezDb.apiHandoffs)
        .where(eq(louezDb.apiHandoffs.id, approval));
      assert.deepEqual(row, { status: "failed", failureCode: "state_changed" });

      // Asked again, the person sees the facts as they are now, and the row takes them.
      const again = await codeOf(record(rental(id)));
      assert.equal(again.code, "APPROVAL_REQUIRED");
      const next = String(again.details.confirmationToken);
      await decide(next);
      assert.equal((await codeOf(record(rental(id), next))).code, "OK");
      assert.deepEqual(await rowsOf(id), [
        { amount: "120.00", currency: "EUR", grossMinor: 12000, insuranceShareMinor: 2400 },
      ]);
    });
  },
);

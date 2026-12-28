import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { after, before, beforeEach, describe, mock, test } from "node:test";

import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";
import type { LateFeeRule } from "@louez/types";

import type { RouterClient } from "@orpc/server";

import type { BaseContext } from "../../context";
import type { ApiEvent } from "../../platform/ports";

import { createMemoryStorage } from "../../platform/memory-storage";
import { createTestNewStores } from "../../platform/test-new-stores";
import { createTestUrls } from "../../platform/test-urls";

process.env.AUTH_SECRET ??= "late-fees-test-secret";
process.env.NODE_ENV = "test";

// tsx loads these packages as CommonJS, whose `export *` names ESM cannot see.
const require = createRequire(import.meta.url);
for (const name of [
  "@louez/types",
  "@louez/utils",
  "@louez/utils/sanitize-rich-text",
  "@louez/validations",
]) {
  const namedExports: Record<string, unknown> = require(name);
  mock.module(name, { namedExports });
}

// A dashboard session, read from a test header: Better Auth stays out.
const SESSION_HEADER = "x-test-session-user";
mock.module("@louez/auth", {
  namedExports: {
    auth: {},
    authInstance: {
      api: {
        getSession: async ({ headers }: { headers: Headers }) => {
          const id = headers.get(SESSION_HEADER);
          return id ? { user: { id, email: `${id}@lf.test` } } : null;
        },
      },
    },
  },
});

// Late fees on the database, through the procedures that cause them: the
// return of everything left, part returns one after another, their undo, the
// store's own amount or cancellation at the return and after it, the
// confirmation a key gets, and the archive that waits for them. The amounts
// themselves are `services/late-fee.test.ts`.

const OWNER = "lf_owner_user_000001";
const STORE = "lf_store_a_000000001";
const CUSTOMER = "lf_customer_00000001";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const DAILY: LateFeeRule = {
  method: "fixed_per_day",
  amount: "15.00",
  graceMinutes: 60,
  cap: "40.00",
};
const RENTAL_RATE: LateFeeRule = {
  method: "rental_rate",
  amount: null,
  graceMinutes: 0,
  cap: null,
};

describe("late fees (database)", { skip: skipWithoutTestDatabase() }, () => {
  let database: TestDatabase;
  let louezDb: typeof import("@louez/db");
  let orpc: typeof import("@orpc/server");
  let orm: typeof import("drizzle-orm");
  let apiKeys: typeof import("../../services/api-keys");
  let router: typeof import("./reservations").dashboardReservationsRouter;

  const events: ApiEvent[] = [];
  const dispatched: string[] = [];
  const ports = {
    planFeatures: async () => ({ apiAccess: true }),
    storage: createMemoryStorage(),
    urls: createTestUrls(),
    afterCommit: (event: ApiEvent) => {
      events.push(event);
    },
    runReservationEffects: async () => {},
    insurance: { createContract: async () => null, cancelContract: async () => {} },
    newStores: createTestNewStores(),
    dispatchEffects: (ids: readonly string[]) => {
      dispatched.push(...ids);
    },
    emailConfigured: () => true,
  };

  before(async () => {
    database = await createTestDatabase("api_late_fees");
    louezDb = await import("@louez/db");
    orpc = await import("@orpc/server");
    orm = await import("drizzle-orm");
    apiKeys = await import("../../services/api-keys");
    ({ dashboardReservationsRouter: router } = await import("./reservations"));

    await louezDb.db.insert(louezDb.users).values({ id: OWNER, email: "owner@lf.test" });
    await louezDb.db.insert(louezDb.stores).values({
      id: STORE,
      userId: OWNER,
      name: "Bikes",
      slug: "lf-store",
      settings: {
        reservationMode: "request",
        currency: "EUR",
        timezone: "UTC",
        advanceNoticeMinutes: 0,
        minRentalMinutes: 0,
      },
    });
    await louezDb.db
      .insert(louezDb.storeMembers)
      .values({ storeId: STORE, userId: OWNER, role: "owner" });
    await louezDb.db.insert(louezDb.customers).values({
      id: CUSTOMER,
      storeId: STORE,
      email: "ada@lf.test",
      firstName: "Ada",
      lastName: "Lovelace",
    });
  });

  after(async () => {
    await louezDb?.db.$client.end();
    await database?.drop();
  });

  beforeEach(async () => {
    events.length = 0;
    dispatched.length = 0;
    for (const table of [
      louezDb.apiEffects,
      louezDb.apiOperations,
      louezDb.apiConfirmations,
      louezDb.payments,
      louezDb.paymentRequests,
      louezDb.reservationActivity,
      louezDb.reservationItemReturns,
      louezDb.reservationItems,
      louezDb.reservations,
      louezDb.products,
    ]) {
      await louezDb.db.delete(table);
    }
  });

  // --- Callers --------------------------------------------------------------------

  const session = (): BaseContext => ({
    headers: new Headers({ [SESSION_HEADER]: OWNER, cookie: `louez_active_store=${STORE}` }),
    transport: "rpc",
    ports,
    receipt: {},
  });

  /** An API key that asks for confirmations, as a new one does. */
  async function agent(payments: "none" | "read" = "read") {
    const created = await apiKeys.createApiKey({
      db: louezDb.db,
      storeId: STORE,
      userId: OWNER,
      name: "Late fees agent",
      permissions: {
        reservations: "write",
        products: "read",
        customers: "read",
        categories: "read",
        payments,
        analytics: "read",
        settings: "read",
      },
    });
    let call = 0;
    return (confirmationToken?: string): BaseContext => ({
      headers: new Headers({
        authorization: `Bearer ${created.key}`,
        "idempotency-key": `lf-call-${created.id}-${++call}`,
        ...(confirmationToken ? { "louez-confirmation": confirmationToken } : {}),
      }),
      transport: "openapi",
      ports,
      receipt: {},
    });
  }

  type Client = RouterClient<typeof router>;
  const client = (context: BaseContext = session()) =>
    orpc.createRouterClient(router, { context, path: ["dashboard", "reservations"] }) as Client;

  async function rejects(promise: Promise<unknown>, code: string) {
    let caught: unknown;
    try {
      await promise;
    } catch (error) {
      caught = error;
    }
    assert.ok(caught, `expected ${code}, the call succeeded`);
    const { data, code: httpCode } = caught as { code?: string; data?: { code?: string } };
    assert.equal(data?.code ?? httpCode, code, String(caught));
    return caught as {
      data: {
        code: string;
        details: Record<string, unknown> & {
          confirmationToken?: string;
          preview?: { summary: string; details: Record<string, unknown> };
        };
      };
    };
  }

  // --- Fixtures ---------------------------------------------------------------------

  let counter = 0;
  const nextId = (prefix: string) => `${prefix}_${String(++counter).padStart(12, "0")}`;

  async function product(values: Partial<typeof louezDb.products.$inferInsert> = {}) {
    const id = nextId("lf_prd");
    await louezDb.db.insert(louezDb.products).values({
      id,
      storeId: STORE,
      name: `Bike ${id}`,
      price: "20.00",
      pricingMode: "day",
      basePeriodMinutes: 1440,
      enforceStrictTiers: true,
      stockKind: "returnable",
      status: "active",
      quantity: 10,
      ...values,
    });
    return id;
  }

  /** An ongoing rental of two days due `lateMs` ago, at 20 a day for each of its units. */
  async function rental(
    rule: LateFeeRule | null,
    lateMs: number,
    lines: Array<{ quantity: number; productId?: string }> = [{ quantity: 2 }],
  ) {
    const id = nextId("lf_res");
    const endDate = new Date(Math.floor((Date.now() - lateMs) / 1000) * 1000);
    const total = lines.reduce((sum, line) => sum + 40 * line.quantity, 0).toFixed(2);
    await louezDb.db.insert(louezDb.reservations).values({
      id,
      storeId: STORE,
      customerId: CUSTOMER,
      number: id.slice(-6),
      status: "ongoing",
      startDate: new Date(endDate.getTime() - 2 * DAY),
      endDate,
      subtotalAmount: total,
      depositAmount: "0.00",
      totalAmount: total,
      depositStatus: "none",
      currency: "EUR",
      source: "manual",
      taxDisplayMode: "inclusive",
      lateFeeRule: rule,
    });
    const items: string[] = [];
    for (const [index, line] of lines.entries()) {
      const itemId = nextId("lf_itm");
      items.push(itemId);
      await louezDb.db.insert(louezDb.reservationItems).values({
        id: itemId,
        reservationId: id,
        productId: line.productId ?? (await product()),
        quantity: line.quantity,
        unitPrice: "40.00",
        depositPerUnit: "0.00",
        totalPrice: (40 * line.quantity).toFixed(2),
        productSnapshot: { name: `Bike ${index + 1}`, description: null, images: [] },
        createdAt: new Date(endDate.getTime() - 3 * DAY + index * 1000),
      });
    }
    return { id, items };
  }

  /** Time goes by: the two days rented are that much further away. */
  const due = (id: string, lateMs: number) => {
    const endDate = new Date(Math.floor((Date.now() - lateMs) / 1000) * 1000);
    return louezDb.db
      .update(louezDb.reservations)
      .set({ startDate: new Date(endDate.getTime() - 2 * DAY), endDate })
      .where(orm.eq(louezDb.reservations.id, id));
  };

  const pay = async (
    id: string,
    amount: string,
    values: Partial<typeof louezDb.payments.$inferInsert> = {},
  ) => {
    const paymentId = nextId("lf_pay");
    await louezDb.db.insert(louezDb.payments).values({
      id: paymentId,
      reservationId: id,
      type: "late_fee",
      method: "cash",
      status: "completed",
      amount,
      currency: "EUR",
      ...values,
    });
    return paymentId;
  };

  const fees = (id: string) =>
    louezDb.db
      .select()
      .from(louezDb.reservationLateFees)
      .where(orm.eq(louezDb.reservationLateFees.reservationId, id))
      .orderBy(louezDb.reservationLateFees.returnedAt, louezDb.reservationLateFees.createdAt);

  /** The late fee lines of its history. */
  const history = async (id: string) =>
    (
      await louezDb.db
        .select()
        .from(louezDb.reservationActivity)
        .where(orm.eq(louezDb.reservationActivity.reservationId, id))
    )
      .map((row) => row.activityType)
      .filter((type) => type.startsWith("late_fee"))
      .sort();

  const returnAll = (id: string, extra: Record<string, unknown> = {}) =>
    client().updateStatus({ id, status: "completed", ...extra });

  const returnPart = (id: string, line: string, quantity: number, extra = {}) =>
    client().recordReturn({
      id,
      lines: [{ reservationItemId: line, quantity }],
      notifyCustomer: false,
      ...extra,
    });

  // --- The return of everything left ---------------------------------------------------

  test("a late return charges its fee with the return, at the return's own time, apart from the total", async () => {
    const { id, items } = await rental(RENTAL_RATE, 5 * HOUR);
    const change = await returnAll(id);
    assert.deepEqual(change.lateFee, {
      outcome: "applied",
      computed: "40.00",
      amount: "40.00",
      currency: "EUR",
    });
    const [row] = await louezDb.db
      .select()
      .from(louezDb.reservations)
      .where(orm.eq(louezDb.reservations.id, id));
    const [fee, ...others] = await fees(id);
    assert.equal(others.length, 0);
    assert.equal(fee?.reservationItemId, items[0]);
    assert.equal(fee?.quantity, 2);
    assert.equal(fee?.returnId, null);
    assert.equal(fee?.amount, "40.00");
    assert.deepEqual(fee?.returnedAt, row?.returnedAt);
    assert.equal(row?.totalAmount, "80.00");
    assert.deepEqual(await history(id), ["late_fee_applied"]);

    const read = await client().get({ id });
    assert.equal(read.lateFee?.applied, "40.00");
    assert.equal(read.lateFee?.due, "40.00");
    assert.equal(read.lateFee?.estimated, null);
    const { items: listed } = await client().list({ status: "completed" });
    assert.equal(listed[0]?.lateFeeDue, "40.00");
  });

  test("in time, or without a rule, a return costs nothing and writes nothing", async () => {
    for (const [rule, late] of [
      [DAILY, 30 * 60_000],
      [DAILY, -DAY],
      [null, 5 * DAY],
    ] as const) {
      const { id } = await rental(rule, late);
      const change = await returnAll(id);
      assert.equal(change.lateFee?.outcome ?? null, rule ? "none" : null);
      assert.deepEqual(await fees(id), []);
      assert.deepEqual(await history(id), []);
    }
  });

  test("the store types another amount, up to the cap, or cancels it with a reason", async () => {
    const typed = await rental(DAILY, 2 * HOUR);
    const refused = await rejects(
      returnAll(typed.id, { lateFee: { amount: "40.01" } }),
      "LATE_FEE_ABOVE_CAP",
    );
    assert.equal(refused.data.details.maxAmount, "40.00");
    assert.equal(
      (await returnAll(typed.id, { lateFee: { amount: "25" } })).lateFee?.amount,
      "25.00",
    );
    const [fee] = await fees(typed.id);
    assert.deepEqual([fee?.computedAmount, fee?.amount], ["15.00", "25.00"]);

    const waived = await rental(DAILY, 2 * HOUR);
    const change = await returnAll(waived.id, { lateFee: { waive: true, reason: "goodwill" } });
    assert.deepEqual(change.lateFee, {
      outcome: "waived",
      computed: "15.00",
      amount: "0.00",
      currency: "EUR",
    });
    const read = await client().get({ id: waived.id });
    assert.equal(read.lateFee?.applied, "0.00");
    assert.equal(read.lateFee?.waived, "15.00");
    assert.equal(read.lateFee?.fees[0]?.waiveReason, "goodwill");
    assert.deepEqual(await history(waived.id), ["late_fee_waived"]);
  });

  test("a fee asked where none can be is refused, and nothing changes", async () => {
    const inTime = await rental(DAILY, 10 * 60_000);
    const asked = { lateFee: { amount: "10.00" } };
    const late = await rejects(returnAll(inTime.id, asked), "LATE_FEE_NOT_APPLICABLE");
    assert.equal(late.data.details.reason, "not_late");
    const noRule = await rental(null, 5 * DAY);
    const rule = await rejects(returnAll(noRule.id, asked), "LATE_FEE_NOT_APPLICABLE");
    assert.equal(rule.data.details.reason, "no_rule");
    const other = await rejects(
      client().updateStatus({ id: inTime.id, status: "cancelled", ...asked }),
      "LATE_FEE_NOT_APPLICABLE",
    );
    assert.equal(other.data.details.reason, "not_returned");
    assert.equal((await client().get({ id: inTime.id })).status, "ongoing");
  });

  test("seven days after the due date it is noted, and charged once the store says so", async () => {
    const { id } = await rental(RENTAL_RATE, 8 * DAY);
    const change = await returnAll(id);
    assert.equal(change.lateFee?.outcome, "suggested");
    assert.equal(change.lateFee?.amount, "0.00");
    assert.deepEqual(await history(id), []);
    const proposed = (await client().get({ id })).lateFee;
    assert.equal(proposed?.due, "0.00");
    assert.equal(proposed?.fees[0]?.suggested, true);

    await client().updateLateFee({ id, lateFee: { amount: "60.00" } });
    const read = await client().get({ id });
    assert.equal(read.lateFee?.due, "60.00");
    assert.equal(read.lateFee?.fees[0]?.computed, change.lateFee?.computed);
    assert.equal(read.lateFee?.fees[0]?.suggested, false);
  });

  test("an extension moves the due date: a rental in time again costs nothing", async () => {
    const { id } = await rental(RENTAL_RATE, 5 * HOUR);
    assert.equal((await client().get({ id })).lateFee?.estimated?.amount, "40.00");
    await due(id, -HOUR);
    assert.equal((await client().get({ id })).lateFee?.estimated, null);
    assert.equal((await returnAll(id)).lateFee?.outcome, "none");
  });

  test("late days are counted in the time zone the rental was priced in, whatever the store's is now", async () => {
    const records = await import("../../services/late-fee-records");
    const { id } = await rental(DAILY, 0);
    // The night the clocks go back in Paris: 23 h 30 on them, 24 h 30 in UTC, the store's own.
    const window = {
      startDate: new Date("2026-10-22T16:00:00Z"),
      endDate: new Date("2026-10-24T16:00:00Z"),
    };
    const quoted = async (pricingTimezone: string | null) => {
      await louezDb.db
        .update(louezDb.reservations)
        .set({ ...window, pricingTimezone })
        .where(orm.eq(louezDb.reservations.id, id));
      const reservation = await records.readLateFeeReservation(louezDb.db, STORE, id);
      assert.ok(reservation);
      const quote = await records.quoteReturnLateFee(louezDb.db, STORE, reservation, {
        returnedAt: new Date("2026-10-25T17:30:00Z"),
      });
      return quote?.computedAmount;
    };
    assert.equal(await quoted("Europe/Paris"), "15.00");
    assert.equal(await quoted(null), "30.00");
  });

  // --- Part returns ----------------------------------------------------------------------

  test("with an amount per day, each return is charged the days not counted yet, up to the cap", async () => {
    const { id, items } = await rental(DAILY, DAY + HOUR / 2);
    const line = items[0]!;
    const first = await returnPart(id, line, 1);
    assert.equal(first.lateFee?.amount, "15.00");
    const [fee] = await fees(id);
    assert.equal(fee?.returnId, first.recorded[0]?.id);
    assert.equal(fee?.reservationItemId, null);

    await due(id, 4 * DAY + HOUR / 2);
    assert.equal((await returnAll(id)).lateFee?.amount, "25.00");
    assert.equal((await client().get({ id })).lateFee?.applied, "40.00");
  });

  test("at the rental's own prices, each return is charged for what it brings back", async () => {
    const { id, items } = await rental(RENTAL_RATE, 5 * HOUR, [{ quantity: 3 }, { quantity: 1 }]);
    assert.equal((await returnPart(id, items[0]!, 2)).lateFee?.amount, "40.00");
    await due(id, DAY + HOUR);
    // One of the first line and the second line, two days each.
    assert.equal((await returnAll(id)).lateFee?.amount, "80.00");
  });

  test("the same action sent again counts nothing twice, and answers the fee it decided", async () => {
    const { id, items } = await rental(DAILY, 5 * HOUR);
    const extra = { actionKey: "late-action-1", lateFee: { amount: "12.00" } };
    const first = await returnPart(id, items[0]!, 1, extra);
    assert.deepEqual(first.lateFee, {
      outcome: "applied",
      computed: "15.00",
      amount: "12.00",
      currency: "EUR",
    });
    // Changed since: the answer is still what that action decided.
    await client().updateLateFee({ id, lateFee: { amount: "15.00" } });
    const again = await returnPart(id, items[0]!, 1, extra);
    assert.equal(again.replayed, true);
    assert.deepEqual(again.lateFee, first.lateFee);
    assert.equal((await fees(id)).length, 1);
    await returnAll(id);
    await rejects(returnAll(id), "RESERVATION_TRANSITION_NOT_ALLOWED");
    assert.equal((await client().get({ id })).lateFee?.applied, "15.00");
  });

  test("two returns at once count each day once", async () => {
    const { id, items } = await rental(DAILY, 5 * HOUR, [{ quantity: 1 }, { quantity: 1 }]);
    await Promise.all(items.map((line) => returnPart(id, line, 1)));
    const amounts = (await fees(id)).map((fee) => fee.amount);
    assert.deepEqual(amounts, ["15.00"]);
  });

  test("the same key with another word on the late fee is refused, and changes nothing", async () => {
    const reused = "RESERVATION_RETURN_ACTION_REUSED";
    const { id, items } = await rental(DAILY, 5 * HOUR, [{ quantity: 1 }, { quantity: 1 }]);
    const charged = { actionKey: "late-action-2", lateFee: { amount: "12.00" } };
    await returnPart(id, items[0]!, 1, charged);
    for (const lateFee of [
      { amount: "15.00" },
      { amount: "0" },
      { waive: true as const, reason: "goodwill" },
      undefined,
    ]) {
      await rejects(returnPart(id, items[0]!, 1, { ...charged, lateFee }), reused);
    }
    // The same amount, written otherwise.
    const same = await returnPart(id, items[0]!, 1, { ...charged, lateFee: { amount: "12" } });
    assert.equal(same.replayed, true);

    await due(id, DAY + 2 * HOUR);
    const waived = {
      actionKey: "late-action-3",
      lateFee: { waive: true as const, reason: "goodwill" },
    };
    await returnPart(id, items[1]!, 1, waived);
    for (const lateFee of [
      { waive: true as const, reason: "agreed_return" },
      { amount: "15.00" },
      undefined,
    ]) {
      await rejects(returnPart(id, items[1]!, 1, { ...waived, lateFee }), reused);
    }
    assert.equal((await returnPart(id, items[1]!, 1, waived)).lateFee?.outcome, "waived");
    // Both returns may be of the same second: in no order.
    assert.deepEqual(
      Object.fromEntries((await fees(id)).map((fee) => [fee.amount, fee.waiveReason])),
      { "12.00": null, "0.00": "goodwill" },
    );
  });

  test("a key that asked nothing of the late fee is refused once it asks", async () => {
    const { id, items } = await rental(DAILY, 5 * HOUR);
    const { lateFee } = await returnPart(id, items[0]!, 1, { actionKey: "late-action-4" });
    assert.equal(lateFee?.amount, "15.00");
    await rejects(
      returnPart(id, items[0]!, 1, { actionKey: "late-action-4", lateFee: { amount: "10.00" } }),
      "RESERVATION_RETURN_ACTION_REUSED",
    );
    const again = await returnPart(id, items[0]!, 1, { actionKey: "late-action-4" });
    assert.deepEqual([again.replayed, again.lateFee], [true, lateFee]);
  });

  test("an undone return is owed nothing for, and its next one is charged for the whole time", async () => {
    const { id, items } = await rental(DAILY, 5 * HOUR);
    const { recorded } = await returnPart(id, items[0]!, 1);
    await client().cancelReturn({ id, returnId: recorded[0]!.id });
    const undone = await client().get({ id });
    assert.equal(undone.lateFee?.applied, "0.00");
    assert.equal(undone.lateFee?.due, "0.00");

    await due(id, DAY + 2 * HOUR);
    assert.equal((await returnAll(id)).lateFee?.amount, "30.00");
    assert.equal((await client().get({ id })).lateFee?.due, "30.00");
  });

  test("a return whose late fee is paid is not undone, whoever asks, until that payment is refunded", async () => {
    const { id, items } = await rental(DAILY, 5 * HOUR);
    const { recorded } = await returnPart(id, items[0]!, 1);
    const undo = { id, returnId: recorded[0]!.id };
    const payment = await pay(id, "10.00");
    const refused = await rejects(client().cancelReturn(undo), "LATE_FEE_BELOW_PAID");
    assert.deepEqual(refused.data.details, { paid: "10.00", currency: "EUR" });
    // A key is refused before it is asked to confirm.
    const asKey = await agent();
    await rejects(client(asKey()).cancelReturn(undo), "LATE_FEE_BELOW_PAID");
    const read = await client().get({ id });
    assert.equal(read.lateFee?.applied, "15.00");
    assert.equal(read.items[0]?.returns[0]?.cancelledAt, null);
    assert.ok(!(await history(id)).includes("late_fee_waived"));

    await pay(id, "10.00", { refundOfPaymentId: payment });
    await client().cancelReturn(undo);
    assert.equal((await client().get({ id })).lateFee?.applied, "0.00");
  });

  test("a return is undone when what is left still covers what was paid", async () => {
    const { id, items } = await rental(RENTAL_RATE, 5 * HOUR, [{ quantity: 2 }, { quantity: 1 }]);
    const first = await returnPart(id, items[0]!, 1);
    const second = await returnPart(id, items[0]!, 1);
    assert.deepEqual([first.lateFee?.amount, second.lateFee?.amount], ["20.00", "20.00"]);
    await pay(id, "20.00");
    await client().cancelReturn({ id, returnId: second.recorded[0]!.id });
    await rejects(
      client().cancelReturn({ id, returnId: first.recorded[0]!.id }),
      "LATE_FEE_BELOW_PAID",
    );
    const { lateFee } = await client().get({ id });
    assert.deepEqual([lateFee?.applied, lateFee?.paid, lateFee?.due], ["20.00", "20.00", "0.00"]);
  });

  test("a payment and the undo of its return at once: one of them is refused", async () => {
    const { id, items } = await rental(DAILY, 5 * HOUR);
    const { recorded } = await returnPart(id, items[0]!, 1);
    // The payment holds the reservation's lock, as its writer takes it.
    let undo: Promise<unknown> | undefined;
    await louezDb.db.transaction(async (tx) => {
      await tx
        .select({ id: louezDb.reservations.id })
        .from(louezDb.reservations)
        .where(orm.eq(louezDb.reservations.id, id))
        .for("update");
      undo = client()
        .cancelReturn({ id, returnId: recorded[0]!.id })
        .then(
          () => "undone",
          (error: { data?: { code?: string } }) => error.data?.code,
        );
      await new Promise((resolve) => setTimeout(resolve, 150));
      await tx.insert(louezDb.payments).values({
        id: nextId("lf_pay"),
        reservationId: id,
        type: "late_fee",
        method: "cash",
        status: "completed",
        amount: "15.00",
        currency: "EUR",
      });
    });
    assert.equal(await undo, "LATE_FEE_BELOW_PAID");
    assert.equal((await client().get({ id })).lateFee?.applied, "15.00");
  });

  test("the day's fee of an action stands while one of its returns does", async () => {
    const { id, items } = await rental(DAILY, 5 * HOUR, [{ quantity: 1 }, { quantity: 1 }]);
    const { recorded } = await client().recordReturn({
      id,
      lines: items.map((line) => ({ reservationItemId: line, quantity: 1 })),
      notifyCustomer: false,
    });
    const [fee] = await fees(id);
    const first = recorded.find((entry) => entry.id === fee?.returnId)!;
    const second = recorded.find((entry) => entry.id !== fee?.returnId)!;
    await client().cancelReturn({ id, returnId: first.id });
    assert.deepEqual(
      (await fees(id)).map((row) => [row.returnId, row.cancelledAt]),
      [[second.id, null]],
    );
    await client().cancelReturn({ id, returnId: second.id });
    assert.equal((await client().get({ id })).lateFee?.applied, "0.00");
  });

  test("what came back before is not charged again when a line that cannot come back in part is left", async () => {
    const service = await product({ stockKind: "untracked" });
    const consumable = await product({ stockKind: "consumable" });
    const { id, items } = await rental(DAILY, 5 * HOUR, [
      { quantity: 1 },
      { quantity: 1, productId: service },
      { quantity: 1, productId: consumable },
    ]);
    await returnPart(id, items[0]!, 1);
    await due(id, 3 * DAY);
    assert.equal((await returnAll(id)).lateFee?.outcome, "none");
  });

  // --- Afterwards ---------------------------------------------------------------------------

  test("the store changes or cancels them after the return, never under what was paid", async () => {
    const { id } = await rental(RENTAL_RATE, 5 * HOUR, [{ quantity: 2 }, { quantity: 1 }]);
    await returnAll(id);
    const lowered = await client().updateLateFee({ id, lateFee: { amount: "30.00" } });
    assert.deepEqual([lowered.previous, lowered.amount, lowered.changed], ["60.00", "30.00", true]);
    // Shared over the lines as the rule charged them.
    assert.deepEqual((await fees(id)).map((fee) => fee.amount).sort(), ["10.00", "20.00"]);
    assert.equal(
      (await client().updateLateFee({ id, lateFee: { amount: "30.00" } })).changed,
      false,
    );

    const payment = await pay(id, "12.00");
    for (const lateFee of [{ waive: true as const, reason: "goodwill" }, { amount: "11.99" }]) {
      const refused = await rejects(client().updateLateFee({ id, lateFee }), "LATE_FEE_BELOW_PAID");
      assert.equal(refused.data.details.paid, "12.00");
    }
    // Down to what was paid, exactly.
    await client().updateLateFee({ id, lateFee: { amount: "12.00" } });
    assert.equal((await client().get({ id })).lateFee?.due, "0.00");
    await client().updateLateFee({ id, lateFee: { amount: "30.00" } });
    await louezDb.db.delete(louezDb.payments).where(orm.eq(louezDb.payments.id, payment));
    await client().updateLateFee({ id, lateFee: { waive: true, reason: "Rain all day" } });
    const read = await client().get({ id });
    assert.equal(read.lateFee?.due, "0.00");
    assert.equal(read.lateFee?.waived, "60.00");
    // Charged after all.
    await client().updateLateFee({ id, lateFee: { amount: "60.00" } });
    const back = await client().get({ id });
    assert.equal(back.lateFee?.waived, "0.00");
    assert.equal(back.lateFee?.fees[0]?.waiveReason, null);
    assert.deepEqual(await history(id), [
      "late_fee_adjusted",
      "late_fee_adjusted",
      "late_fee_adjusted",
      "late_fee_adjusted",
      "late_fee_applied",
      "late_fee_waived",
    ]);
  });

  test("refused without a fee, above the cap, and on an archived reservation", async () => {
    const none = await rental(DAILY, 0);
    await returnAll(none.id);
    const refused = await rejects(
      client().updateLateFee({ id: none.id, lateFee: { amount: "5.00" } }),
      "LATE_FEE_NOT_APPLICABLE",
    );
    assert.equal(refused.data.details.reason, "no_fee");

    const { id } = await rental(DAILY, 5 * HOUR);
    await returnAll(id);
    await rejects(
      client().updateLateFee({ id, lateFee: { amount: "40.50" } }),
      "LATE_FEE_ABOVE_CAP",
    );
    await louezDb.db
      .update(louezDb.reservations)
      .set({ archivedAt: new Date() })
      .where(orm.eq(louezDb.reservations.id, id));
    await rejects(
      client().updateLateFee({ id, lateFee: { amount: "5.00" } }),
      "RESERVATION_ARCHIVED",
    );
  });

  test("nothing is charged of a fee only by cancelling it, with a reason", async () => {
    const { id, items } = await rental(DAILY, 5 * HOUR);
    const zero = { lateFee: { amount: "0" } };
    const refused = await rejects(returnAll(id, zero), "LATE_FEE_REASON_REQUIRED");
    assert.equal(refused.data.details.computed, "15.00");
    await rejects(returnPart(id, items[0]!, 1, zero), "LATE_FEE_REASON_REQUIRED");
    assert.deepEqual(await fees(id), []);
    assert.equal((await client().get({ id })).status, "ongoing");
    await returnAll(id);
    await rejects(client().updateLateFee({ id, ...zero }), "LATE_FEE_REASON_REQUIRED");
    assert.deepEqual(await history(id), ["late_fee_applied"]);
  });

  test("a row an adjusted amount leaves nothing on is not a proposal", async () => {
    const { id } = await rental(RENTAL_RATE, 5 * HOUR, [{ quantity: 2 }, { quantity: 1 }]);
    await returnAll(id);
    await client().updateLateFee({ id, lateFee: { amount: "0.01" } });
    const read = (await client().get({ id })).lateFee;
    assert.deepEqual(read?.fees.map((fee) => [fee.amount, fee.suggested]).sort(), [
      ["0.00", false],
      ["0.01", false],
    ]);
  });

  test("what a capture under way takes can neither be cancelled nor lowered", async () => {
    const { id } = await rental(DAILY, 5 * HOUR);
    await returnAll(id);
    await pay(id, "300.00", {
      type: "deposit_hold",
      method: "stripe",
      status: "authorized",
      lateFeeReserved: "15.00",
      lateFeeReservedUntil: new Date(Date.now() + 60_000),
    });
    assert.equal((await client().get({ id })).lateFee?.due, "0.00");
    await rejects(
      client().updateLateFee({ id, lateFee: { waive: true, reason: "goodwill" } }),
      "LATE_FEE_BELOW_PAID",
    );
    await rejects(
      client().updateLateFee({ id, lateFee: { amount: "10.00" } }),
      "LATE_FEE_BELOW_PAID",
    );
    // Lapsed, it holds nothing back.
    await louezDb.db
      .update(louezDb.payments)
      .set({ lateFeeReservedUntil: new Date(Date.now() - 1_000) });
    assert.equal((await client().get({ id })).lateFee?.due, "15.00");
  });

  test("an open payment link closes when what is owed changes", async () => {
    const { id } = await rental(DAILY, 5 * HOUR);
    await returnAll(id);
    const requestId = nextId("lf_req");
    await louezDb.db.insert(louezDb.paymentRequests).values({
      id: requestId,
      storeId: STORE,
      reservationId: id,
      token: `token-${requestId}`,
      amount: "15.00",
      description: "Late fees",
      type: "late_fee",
      expiresAt: new Date(Date.now() + DAY),
    });
    await pay(id, "15.00", {
      method: "stripe",
      status: "pending",
      stripeCheckoutSessionId: `cs_${requestId}`,
      origin: "payment_request",
      paymentRequestId: requestId,
    });
    await client().updateLateFee({ id, lateFee: { amount: "10.00" } });
    const [request] = await louezDb.db.select().from(louezDb.paymentRequests);
    assert.equal(request?.status, "cancelled");
    const [expiry] = await louezDb.db
      .select()
      .from(louezDb.apiEffects)
      .where(orm.eq(louezDb.apiEffects.type, "payment.rentalSessionsExpiry"));
    assert.ok(expiry && dispatched.includes(expiry.id));
  });

  test("each payment says whether an invoice bills it", async () => {
    const { id } = await rental(DAILY, 5 * HOUR);
    await returnAll(id);
    const billed = await pay(id, "10.00");
    const free = await pay(id, "5.00");
    await louezDb.db
      .insert(louezDb.invoicePayments)
      .values({ id: nextId("lf_inp"), invoiceId: nextId("lf_inv"), paymentId: billed });
    const invoiced = new Map(
      (await client().get({ id })).payments.map((payment) => [payment.id, payment.invoiced]),
    );
    assert.deepEqual([invoiced.get(billed), invoiced.get(free)], [true, false]);
  });

  test("the archive waits for a late fee to be paid", async () => {
    const { id } = await rental(DAILY, 5 * HOUR);
    await pay(id, "80.00", { type: "rental" });
    await returnAll(id);
    assert.deepEqual((await client().get({ id })).archiveBlockers, ["balance_due"]);
    await rejects(client().archive({ id }), "RESERVATION_NOT_ARCHIVABLE");
    await pay(id, "15.00");
    assert.equal((await client().archive({ id })).changed, true);
  });

  // --- Lines that never come back in part ---------------------------------------------

  /** A line typed by hand on the reservation, rented with the rest: 40.00 for the two days. */
  const customLine = async (reservationId: string, startDate: Date) => {
    const id = nextId("lf_cst");
    await louezDb.db.insert(louezDb.reservationItems).values({
      id,
      reservationId,
      productId: null,
      isCustomItem: true,
      quantity: 1,
      unitPrice: "40.00",
      depositPerUnit: "0.00",
      totalPrice: "40.00",
      productSnapshot: { name: "Tent", description: null, images: [] },
      createdAt: startDate,
    });
    return id;
  };

  test("a line typed by hand is charged with the last returnable one, partial return or not, and once", async () => {
    // A day late: 20.00 for each bike, and 20.00 for the tent.
    const { id, items } = await rental(RENTAL_RATE, DAY - HOUR, [{ quantity: 2 }]);
    const tent = await customLine(id, new Date());
    const whole = (await client().get({ id })).lateFee?.estimated?.amount;

    const first = await returnPart(id, items[0]!, 1);
    const shown = await client().previewLateFee({
      id,
      lines: [{ reservationItemId: items[0]!, quantity: 1 }],
    });
    const last = await returnPart(id, items[0]!, 1);
    assert.equal(shown.computed, last.lateFee?.computed, "the dialog shows it too");
    const rows = await fees(id);
    const ofTent = rows.filter((fee) => fee.reservationItemId === tent);
    assert.equal(ofTent.length, 1);
    assert.equal(ofTent[0]?.returnId, last.recorded[0]?.id);
    assert.ok(Number(ofTent[0]?.amount) > 0);
    const total = Number(first.lateFee?.amount) + Number(last.lateFee?.amount);
    assert.equal(total.toFixed(2), whole, "as if all came back at once");

    // Closed later on: it came back with the last bike.
    await due(id, 3 * DAY);
    assert.equal((await client().get({ id })).lateFee?.estimated, null);
    const closed = await returnAll(id);
    assert.equal(closed.lateFee?.amount, "0.00");
    assert.equal((await client().get({ id })).lateFee?.applied, total.toFixed(2));
  });

  test("undoing any return puts that line out again: its next last return charges it for the whole time, once", async () => {
    const { id, items } = await rental(RENTAL_RATE, DAY - HOUR, [{ quantity: 1 }, { quantity: 1 }]);
    const tent = await customLine(id, new Date());
    const first = await returnPart(id, items[0]!, 1);
    await returnPart(id, items[1]!, 1);
    const ofTent = async () =>
      (await fees(id)).filter((fee) => fee.reservationItemId === tent && fee.cancelledAt === null);
    assert.equal((await ofTent()).length, 1);

    // The first bike went back out: the tent did too, though the last return stands.
    await client().cancelReturn({ id, returnId: first.recorded[0]!.id });
    assert.deepEqual(await ofTent(), []);

    await due(id, 2 * DAY);
    await returnPart(id, items[0]!, 1);
    const [again] = await ofTent();
    assert.equal(again?.amount, "40.00");
    assert.equal((await returnAll(id)).lateFee?.amount, "0.00");
    assert.equal((await ofTent()).length, 1);
  });

  test("on time with the last returnable one, that line is on time, whenever the reservation is closed", async () => {
    const { id, items } = await rental(RENTAL_RATE, -HOUR, [{ quantity: 1 }]);
    await customLine(id, new Date());
    await returnPart(id, items[0]!, 1);
    await due(id, 5 * HOUR);
    await returnAll(id);
    assert.deepEqual(await fees(id), []);
  });

  // --- The dialog, keys and agents ---------------------------------------------------------

  test("the dialog reads what the return being filled in would charge, and writes nothing", async () => {
    const { id, items } = await rental(RENTAL_RATE, 5 * HOUR);
    const all = await client().previewLateFee({ id });
    assert.deepEqual([all.late, all.computed, all.maxAmount], [true, "40.00", null]);
    const part = await client().previewLateFee({
      id,
      lines: [{ reservationItemId: items[0]!, quantity: 1 }],
    });
    assert.equal(part.computed, "20.00");
    assert.deepEqual(await fees(id), []);
    const plain = await rental(null, 5 * HOUR);
    assert.equal((await client().previewLateFee({ id: plain.id })).ruleSnapshot, null);
    const key = await agent();
    await rejects(client(key()).previewLateFee({ id }), "SESSION_ONLY");
  });

  test("a key sees the fee before it is charged, changed or cancelled", async () => {
    const key = await agent();
    const { id } = await rental(DAILY, 5 * HOUR);
    const input = { id, status: "completed" } as const;
    const asked = await rejects(client(key()).updateStatus(input), "CONFIRMATION_REQUIRED");
    assert.deepEqual(asked.data.details.preview?.details.lateFee, {
      outcome: "applied",
      amount: "15.00",
      currency: "EUR",
      reason: null,
    });
    assert.deepEqual(await fees(id), []);

    const change = await client(key(asked.data.details.confirmationToken)).updateStatus(input);
    assert.equal(change.lateFee?.amount, "15.00");

    const change2 = { id, lateFee: { waive: true, reason: "goodwill" } } as const;
    const ask2 = await rejects(client(key()).updateLateFee(change2), "CONFIRMATION_REQUIRED");
    const done = await client(key(ask2.data.details.confirmationToken)).updateLateFee(change2);
    assert.equal(done.amount, "0.00");
  });

  test("a day begun since the preview asks again, unless the key gave the amount", async () => {
    const key = await agent();
    // The second day begins two seconds from now.
    const almost = DAY + HOUR - 2_000;
    const computed = await rental(DAILY, almost);
    const typed = await rental(DAILY, almost);
    const byRule = { id: computed.id, status: "completed" } as const;
    const byKey = { id: typed.id, status: "completed", lateFee: { amount: "15.00" } } as const;
    const [ruleAsked, keyAsked] = await Promise.all([
      rejects(client(key()).updateStatus(byRule), "CONFIRMATION_REQUIRED"),
      rejects(client(key()).updateStatus(byKey), "CONFIRMATION_REQUIRED"),
    ]);
    await new Promise((resolve) => setTimeout(resolve, 3_000));
    await rejects(
      client(key(ruleAsked.data.details.confirmationToken)).updateStatus(byRule),
      "CONFIRMATION_INVALID",
    );
    const again = await rejects(client(key()).updateStatus(byRule), "CONFIRMATION_REQUIRED");
    const grown = await client(key(again.data.details.confirmationToken)).updateStatus(byRule);
    assert.equal(grown.lateFee?.amount, "30.00");
    const kept = await client(key(keyAsked.data.details.confirmationToken)).updateStatus(byKey);
    assert.equal(kept.lateFee?.amount, "15.00");
  });

  test("a return in time asks a key nothing, as before", async () => {
    const key = await agent();
    const { id } = await rental(DAILY, 0);
    assert.equal((await client(key()).updateStatus({ id, status: "completed" })).to, "completed");
  });

  test("without read access to payments, what was paid and what is due stay out", async () => {
    const key = await agent("none");
    const { id } = await rental(DAILY, 5 * HOUR);
    await returnAll(id);
    const read = await client(key()).get({ id });
    assert.equal(read.lateFee?.applied, "15.00");
    assert.deepEqual([read.lateFee?.paid, read.lateFee?.due], [null, null]);
    const applied = read.activity.find((entry) => entry.activityType === "late_fee_applied");
    assert.equal(applied?.metadata?.amount, "15.00");
    const { items: listed } = await client(key()).list({ status: "completed" });
    assert.equal(listed[0]?.lateFeeDue, null);
  });
});

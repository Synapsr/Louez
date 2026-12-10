import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { after, before, beforeEach, describe, mock, test } from "node:test";

import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";

import type { RouterClient } from "@orpc/server";

import type { BaseContext } from "../../context";
import type { ApiEvent } from "../../platform/ports";

import { createMemoryStorage } from "../../platform/memory-storage";
import { createTestNewStores } from "../../platform/test-new-stores";
import { createTestUrls, TEST_APP_URL } from "../../platform/test-urls";

process.env.AUTH_SECRET ??= "deposit-returns-test-secret";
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
          return id ? { user: { id, email: `${id}@dr.test` } } : null;
        },
      },
    },
  },
});

// The follow-up of a deposit's return through `call()`, on the database: the
// reservation's `depositReturn` and the list of overdue deposit returns, with
// the store's deadline on or off, as each caller may read them.

const OWNER = "dr_owner_user_000001";
const STORE = "dr_store_a_000000001";
const OTHER_STORE = "dr_store_b_000000001";
const CUSTOMER = "dr_customer_00000001";
const OTHER_CUSTOMER = "dr_customer_00000002";
const SETTINGS = {
  reservationMode: "request",
  advanceNoticeMinutes: 0,
  currency: "EUR",
  country: "FR",
  timezone: "Europe/Paris",
} as const;

const DAY = 86_400_000;
const ago = (ms: number) => new Date(Date.now() - ms);

describe("deposit return follow-up (database)", { skip: skipWithoutTestDatabase() }, () => {
  let database: TestDatabase;
  let louezDb: typeof import("@louez/db");
  let orpc: typeof import("@orpc/server");
  let orm: typeof import("drizzle-orm");
  let apiKeys: typeof import("../../services/api-keys");
  let reservationsRouter: typeof import("./reservations").dashboardReservationsRouter;
  let paymentsRouter: typeof import("./payments").dashboardPaymentsRouter;

  const ports = {
    planFeatures: async () => ({ apiAccess: true }),
    runReservationEffects: async () => {},
    insurance: { createContract: async () => null, cancelContract: async () => {} },
    newStores: createTestNewStores(),
    dispatchEffects: () => {},
    storage: createMemoryStorage(),
    urls: createTestUrls(),
    afterCommit: (_event: ApiEvent) => {},
  };

  let sequence = 0;
  const nextId = (prefix: string) => `${prefix}_${String(++sequence).padStart(12, "0")}`;

  before(async () => {
    database = await createTestDatabase("api_deposit_returns");
    louezDb = await import("@louez/db");
    orpc = await import("@orpc/server");
    orm = await import("drizzle-orm");
    apiKeys = await import("../../services/api-keys");
    ({ dashboardReservationsRouter: reservationsRouter } = await import("./reservations"));
    ({ dashboardPaymentsRouter: paymentsRouter } = await import("./payments"));

    await louezDb.db.insert(louezDb.users).values({ id: OWNER, email: "owner@dr.test" });
    await louezDb.db.insert(louezDb.storeMembers).values([
      { storeId: STORE, userId: OWNER, role: "owner" },
      { storeId: OTHER_STORE, userId: OWNER, role: "owner" },
    ]);
    await louezDb.db.insert(louezDb.customers).values([
      {
        id: CUSTOMER,
        storeId: STORE,
        email: "ada@dr.test",
        firstName: "Ada",
        lastName: "Lovelace",
      },
      {
        id: OTHER_CUSTOMER,
        storeId: OTHER_STORE,
        email: "grace@dr.test",
        firstName: "Grace",
        lastName: "Hopper",
      },
    ]);
  });

  after(async () => {
    await louezDb?.db.$client.end();
    await database?.drop();
  });

  beforeEach(async () => {
    const { db } = louezDb;
    for (const table of [
      louezDb.apiOperations,
      louezDb.apiKeys,
      louezDb.payments,
      louezDb.reservations,
      louezDb.stores,
    ]) {
      await db.delete(table);
    }
    await db.insert(louezDb.stores).values([
      { id: STORE, userId: OWNER, name: "Brest Surf", slug: "dr-brest-surf", settings: SETTINGS },
      { id: OTHER_STORE, userId: OWNER, name: "Other", slug: "dr-other", settings: SETTINGS },
    ]);
  });

  // --- Callers --------------------------------------------------------------

  function session(store = STORE): BaseContext {
    return {
      headers: new Headers({ [SESSION_HEADER]: OWNER, cookie: `louez_active_store=${store}` }),
      transport: "rpc",
      ports,
      receipt: {},
    };
  }

  type Permissions = Parameters<typeof apiKeys.createApiKey>[0]["permissions"];
  const reader: Permissions = {
    reservations: "read",
    products: "none",
    customers: "read",
    categories: "none",
    payments: "read",
    analytics: "none",
    settings: "none",
  };

  async function apiKey(permissions: Permissions = reader, storeId = STORE) {
    const created = await apiKeys.createApiKey({
      db: louezDb.db,
      storeId,
      userId: OWNER,
      name: "Deposit agent",
      permissions,
    });
    return (): BaseContext => ({
      headers: new Headers({ authorization: `Bearer ${created.key}` }),
      transport: "openapi",
      ports,
      receipt: {},
    });
  }

  const get = (id: string, context: BaseContext = session()) =>
    (
      orpc.createRouterClient(reservationsRouter, {
        context,
        path: ["dashboard", "reservations"],
      }) as RouterClient<typeof reservationsRouter>
    ).get({ id });

  const listOverdue = (
    context: BaseContext = session(),
    input: { cursor?: string; limit?: number } = {},
  ) =>
    (
      orpc.createRouterClient(paymentsRouter, {
        context,
        path: ["dashboard", "payments"],
      }) as RouterClient<typeof paymentsRouter>
    ).listOverdueDepositReturns(input);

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
  }

  // --- Fixtures -------------------------------------------------------------

  async function setDeadline(days: number | null, store = STORE) {
    await louezDb.db
      .update(louezDb.stores)
      .set({ settings: { ...SETTINGS, depositReturnDeadlineDays: days } })
      .where(orm.eq(louezDb.stores.id, store));
  }

  /** A reservation, returned `returnedDaysAgo` days and a half ago unless it is not completed. */
  async function reservation(
    options: {
      store?: string;
      status?: "completed" | "ongoing" | "cancelled";
      returnedDaysAgo?: number;
      isTest?: boolean;
      archived?: boolean;
    } = {},
  ) {
    const id = nextId("dr_res");
    const store = options.store ?? STORE;
    const status = options.status ?? "completed";
    await louezDb.db.insert(louezDb.reservations).values({
      id,
      storeId: store,
      customerId: store === STORE ? CUSTOMER : OTHER_CUSTOMER,
      number: `R-${sequence}`,
      status,
      startDate: ago(30 * DAY),
      endDate: ago(25 * DAY),
      subtotalAmount: "80.00",
      depositAmount: "300.00",
      totalAmount: "80.00",
      currency: "EUR",
      pickedUpAt: ago(30 * DAY),
      // Half a day past the whole days, clear of any day's boundary once stored to the second.
      returnedAt:
        status === "completed" ? ago((options.returnedDaysAgo ?? 20) * DAY + DAY / 2) : null,
      isTest: options.isTest ?? false,
      archivedAt: options.archived ? ago(DAY) : null,
    });
    return id;
  }

  async function payment(
    reservationId: string,
    type: "deposit" | "deposit_return" | "deposit_hold" | "deposit_capture" | "damage",
    amount: string,
    options: {
      method?: "cash" | "transfer" | "stripe";
      status?: "completed" | "authorized";
      currency?: string;
    } = {},
  ) {
    await louezDb.db.insert(louezDb.payments).values({
      id: nextId("dr_pay"),
      reservationId,
      type,
      amount,
      method:
        options.method ??
        (type.startsWith("deposit_") && type !== "deposit_return" ? "stripe" : "cash"),
      status: options.status ?? "completed",
      stripePaymentIntentId:
        type === "deposit_hold" || type === "deposit_capture" ? "pi_test" : null,
      currency: options.currency ?? "EUR",
      paidAt: ago(20 * DAY),
    });
  }

  // --- The reservation ------------------------------------------------------

  test("without a deadline, a returned reservation shows no follow-up", async () => {
    const id = await reservation();
    await payment(id, "deposit", "300.00");
    assert.equal((await get(id)).depositReturn, null);
  });

  test("with a deadline, a returned reservation's deposit shows its breakdown, due or overdue", async () => {
    await setDeadline(14);
    const overdue = await reservation({ returnedDaysAgo: 20 });
    await payment(overdue, "deposit", "500.00", { method: "transfer" });
    await payment(overdue, "damage", "120.00");
    await payment(overdue, "deposit_return", "100.00");
    const read = await get(overdue);
    assert.deepEqual(
      { ...read.depositReturn, returnedAt: undefined, dueAt: undefined },
      {
        status: "overdue",
        currency: "EUR",
        heldOnCard: "0.00",
        collected: "500.00",
        retained: "120.00",
        returned: "100.00",
        remaining: "280.00",
        returnedAt: undefined,
        dueAt: undefined,
        // Six days and a half past its due date: a day begun counts.
        daysOverdue: 7,
        deadlineDays: 14,
      },
    );
    assert.equal(read.depositReturn?.dueAt.getTime(), (read.returnedAt?.getTime() ?? 0) + 14 * DAY);

    const due = await reservation({ returnedDaysAgo: 3 });
    await payment(due, "deposit", "300.00");
    assert.equal((await get(due)).depositReturn?.status, "due");

    const settled = await reservation({ returnedDaysAgo: 30 });
    await payment(settled, "deposit", "300.00");
    await payment(settled, "deposit_return", "300.00");
    assert.equal((await get(settled)).depositReturn?.status, "settled");
  });

  test("a card hold is no money to give back; a capture is, unless kept for damages", async () => {
    await setDeadline(7);
    const held = await reservation({ returnedDaysAgo: 20 });
    await payment(held, "deposit_hold", "300.00", { status: "authorized" });
    const heldRead = (await get(held)).depositReturn;
    assert.equal(heldRead?.status, "settled");
    assert.equal(heldRead?.heldOnCard, "300.00");
    assert.equal(heldRead?.collected, "0.00");

    const captured = await reservation({ returnedDaysAgo: 20 });
    await payment(captured, "deposit_hold", "300.00", { status: "completed" });
    await payment(captured, "deposit_capture", "90.00");
    const capturedRead = (await get(captured)).depositReturn;
    assert.equal(capturedRead?.status, "overdue");
    assert.equal(capturedRead?.collected, "90.00");
    assert.equal(capturedRead?.retained, "0.00");
    assert.equal(capturedRead?.remaining, "90.00");

    // The damages recorded are what the store keeps of it.
    await payment(captured, "damage", "90.00");
    const keptRead = (await get(captured)).depositReturn;
    assert.equal(keptRead?.status, "settled");
    assert.equal(keptRead?.retained, "90.00");
  });

  test("a payment in another currency than the reservation's counts for nothing", async () => {
    await setDeadline(7);
    const id = await reservation({ returnedDaysAgo: 20 });
    await payment(id, "deposit", "100.00");
    await payment(id, "deposit_capture", "90.00", { currency: "USD" });
    const read = (await get(id)).depositReturn;
    assert.equal(read?.currency, "EUR");
    assert.equal(read?.collected, "100.00");
    assert.equal(read?.remaining, "100.00");
  });

  test("the due date counts calendar days in the store's time zone", async () => {
    await setDeadline(1);
    await louezDb.db
      .update(louezDb.stores)
      .set({ settings: { ...SETTINGS, timezone: "Europe/Paris", depositReturnDeadlineDays: 1 } })
      .where(orm.eq(louezDb.stores.id, STORE));
    const id = await reservation();
    // Saturday 28 March 2026, 23:30 in Paris; the clocks go forward that night.
    await louezDb.db
      .update(louezDb.reservations)
      .set({ returnedAt: new Date("2026-03-28T22:30:00Z") })
      .where(orm.eq(louezDb.reservations.id, id));
    await payment(id, "deposit", "100.00");
    assert.equal(
      (await get(id)).depositReturn?.dueAt.toISOString(),
      "2026-03-29T21:30:00.000Z",
      "Sunday 29 March, 23:30 in Paris",
    );
  });

  test("no follow-up before the return, without a deposit, or without payments read", async () => {
    await setDeadline(14);
    const ongoing = await reservation({ status: "ongoing" });
    await payment(ongoing, "deposit", "300.00");
    assert.equal((await get(ongoing)).depositReturn, null);

    const noDeposit = await reservation();
    assert.equal((await get(noDeposit)).depositReturn, null);

    const returned = await reservation();
    await payment(returned, "deposit", "300.00");
    const noPayments = await apiKey({ ...reader, payments: "none" });
    assert.equal((await get(returned, noPayments())).depositReturn, null);
    assert.equal((await get(returned, (await apiKey())())).depositReturn?.status, "overdue");
  });

  // --- The list -------------------------------------------------------------

  test("the list holds the overdue deposits only, oldest due first, for the store", async () => {
    // Off: nothing is followed, whatever the payments.
    const late = await reservation({ returnedDaysAgo: 20 });
    await payment(late, "deposit", "300.00");
    assert.deepEqual(await listOverdue(), { deadlineDays: null, items: [], nextCursor: null });

    await setDeadline(14);
    const later = await reservation({ returnedDaysAgo: 30 });
    await payment(later, "deposit", "200.00");
    await payment(later, "deposit_return", "50.00");
    // Due, settled, a card hold, not returned, another store's, a test reservation.
    const due = await reservation({ returnedDaysAgo: 5 });
    await payment(due, "deposit", "300.00");
    const settled = await reservation({ returnedDaysAgo: 20 });
    await payment(settled, "deposit", "300.00");
    await payment(settled, "deposit_return", "300.00");
    const held = await reservation({ returnedDaysAgo: 20 });
    await payment(held, "deposit_hold", "300.00", { status: "authorized" });
    const captured = await reservation({ returnedDaysAgo: 20 });
    await payment(captured, "deposit_capture", "300.00");
    // An archived reservation: the archive took its capture as settled.
    const archived = await reservation({ returnedDaysAgo: 20, archived: true });
    await payment(archived, "deposit_capture", "300.00");
    // A capture kept for damages, and one in another currency than the reservation's.
    const kept = await reservation({ returnedDaysAgo: 20 });
    await payment(kept, "deposit_capture", "300.00");
    await payment(kept, "damage", "300.00");
    const dollars = await reservation({ returnedDaysAgo: 20 });
    await payment(dollars, "deposit_capture", "300.00", { currency: "USD" });
    const ongoing = await reservation({ status: "ongoing" });
    await payment(ongoing, "deposit", "300.00");
    await setDeadline(14, OTHER_STORE);
    const other = await reservation({ store: OTHER_STORE, returnedDaysAgo: 20 });
    await payment(other, "deposit", "300.00");
    const testBooking = await reservation({ returnedDaysAgo: 20, isTest: true });
    await payment(testBooking, "deposit", "300.00");

    const key = await apiKey();
    const page = await listOverdue(key());
    assert.equal(page.deadlineDays, 14);
    // A capture neither kept for damages nor refunded is owed back, as cash is.
    assert.deepEqual(
      page.items.map((item) => item.reservation.id),
      [later, late, captured],
    );
    const [first] = page.items;
    assert.equal(first?.depositReturn.remaining, "150.00");
    assert.equal(first?.depositReturn.status, "overdue");
    assert.equal(first?.depositReturn.daysOverdue, 17);
    assert.equal(first?.reservation.customerName, "Ada Lovelace");
    assert.equal(
      first?.reservation.links.dashboard,
      `${TEST_APP_URL}/dashboard/reservations/${later}?store=${STORE}`,
    );
    assert.equal(page.nextCursor, null);

    // Nobody owes a test reservation's deposit: not even the dashboard lists it.
    const fromDashboard = (await listOverdue()).items.map((item) => item.reservation.id);
    assert.deepEqual(fromDashboard, [later, late, captured]);
    assert.ok(!fromDashboard.includes(testBooking));
    // Nor an archived one: the archive keeps it out of what needs a look.
    assert.ok(!fromDashboard.includes(archived));

    // The other store's key reads its own.
    const otherKey = await apiKey(reader, OTHER_STORE);
    assert.deepEqual(
      (await listOverdue(otherKey())).items.map((item) => item.reservation.id),
      [other],
    );
  });

  test("the list pages with a cursor, and refuses one it did not give", async () => {
    await setDeadline(1);
    const ids: string[] = [];
    for (const days of [9, 8, 7]) {
      const id = await reservation({ returnedDaysAgo: days });
      await payment(id, "deposit", "100.00");
      ids.push(id);
    }
    const first = await listOverdue(session(), { limit: 2 });
    assert.deepEqual(
      first.items.map((item) => item.reservation.id),
      ids.slice(0, 2),
    );
    assert.ok(first.nextCursor);
    const second = await listOverdue(session(), { limit: 2, cursor: first.nextCursor });
    assert.deepEqual(
      second.items.map((item) => item.reservation.id),
      ids.slice(2),
    );
    assert.equal(second.nextCursor, null);
    await rejects(listOverdue(session(), { cursor: "not-a-cursor" }), "INVALID_CURSOR");
  });

  test("the list needs payments and reservations read; without customers, no name", async () => {
    await setDeadline(14);
    const id = await reservation();
    await payment(id, "deposit", "300.00");
    await rejects(
      listOverdue((await apiKey({ ...reader, payments: "none" }))()),
      "PERMISSION_DENIED",
    );
    await rejects(
      listOverdue((await apiKey({ ...reader, reservations: "none" }))()),
      "PERMISSION_DENIED",
    );
    const noCustomers = await listOverdue((await apiKey({ ...reader, customers: "none" }))());
    assert.equal(noCustomers.items[0]?.reservation.id, id);
    assert.equal(noCustomers.items[0]?.reservation.customerName, null);
  });
});

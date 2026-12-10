import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { after, before, beforeEach, describe, mock, test } from "node:test";

import {
  createTestDatabase,
  raceOnOpenTransaction,
  skipWithoutTestDatabase,
  type TestDatabase,
} from "@louez/db/testing";

import type { RouterClient } from "@orpc/server";

import type { BaseContext } from "../../context";
import type { ApiEvent } from "../../platform/ports";

import { createMemoryStorage } from "../../platform/memory-storage";
import { createTestNewStores } from "../../platform/test-new-stores";
import { createTestUrls } from "../../platform/test-urls";

process.env.AUTH_SECRET ??= "reservation-archive-test-secret";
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
          return id ? { user: { id, email: `${id}@ra.test` } } : null;
        },
      },
    },
  },
});

// The archive of closed reservations through its procedures, on the database:
// which reservations enter it and which are refused for their money, the lock
// it decides under, who may write it, and where archived reservations are
// left out (the daily list, the calendar, the planning) or still read (the
// archive, the API, the search, the statistics, the customers).

const OWNER = "ra_owner_user_000001";
const STORE = "ra_store_a_000000001";
const OTHER_STORE = "ra_store_b_000000001";
const CUSTOMER = "ra_customer_00000001";
const OTHER_CUSTOMER = "ra_customer_00000002";
// Auckland is 13 hours ahead of UTC at New Year: a rental that starts on
// 1 January 2030 at 09:00 there starts on 31 December 2029 in UTC.
const TIMEZONE = "Pacific/Auckland";

const START = new Date("2030-06-01T09:00:00Z");
const END = new Date("2030-06-03T09:00:00Z");
const FUTURE = new Date("2037-01-01T00:00:00Z");
const PAST = new Date("2001-01-01T00:00:00Z");

type Status =
  | "pending"
  | "confirmed"
  | "ongoing"
  | "completed"
  | "cancelled"
  | "rejected"
  | "quote"
  | "declined";

describe("reservation archive (database)", { skip: skipWithoutTestDatabase() }, () => {
  let database: TestDatabase;
  let louezDb: typeof import("@louez/db");
  let orpc: typeof import("@orpc/server");
  let orm: typeof import("drizzle-orm");
  let apiKeys: typeof import("../../services/api-keys");
  let reservationsService: typeof import("../../services/reservations");
  let routers: {
    reservations: typeof import("./reservations").dashboardReservationsRouter;
    search: typeof import("./search").dashboardSearchRouter;
    products: typeof import("./products").dashboardProductsRouter;
    analytics: typeof import("./analytics").dashboardAnalyticsRouter;
    payments: typeof import("./payments").dashboardPaymentsRouter;
  };

  const events: ApiEvent[] = [];
  const ports = {
    planFeatures: async () => ({ apiAccess: true }),
    storage: createMemoryStorage(),
    urls: createTestUrls(),
    afterCommit: (event: ApiEvent) => {
      events.push(event);
    },
    runReservationEffects: async () => {},
    // A payment deleted is written by the service itself: the port is never called.
    paymentRecords: {} as never,
    insurance: {
      createContract: async () => null,
      cancelContract: async () => {},
    },
    newStores: createTestNewStores(),
    dispatchEffects: () => {},
    emailConfigured: () => true,
    smsConfigured: () => true,
  };

  const settings = {
    reservationMode: "request" as const,
    currency: "EUR",
    timezone: TIMEZONE,
    pendingBlocksAvailability: false,
    advanceNoticeMinutes: 0,
    minRentalMinutes: 0,
    turnoverBufferMinutes: 0,
  };

  before(async () => {
    database = await createTestDatabase("api_reservation_archive");
    louezDb = await import("@louez/db");
    orpc = await import("@orpc/server");
    orm = await import("drizzle-orm");
    apiKeys = await import("../../services/api-keys");
    reservationsService = await import("../../services/reservations");
    routers = {
      reservations: (await import("./reservations")).dashboardReservationsRouter,
      search: (await import("./search")).dashboardSearchRouter,
      products: (await import("./products")).dashboardProductsRouter,
      analytics: (await import("./analytics")).dashboardAnalyticsRouter,
      payments: (await import("./payments")).dashboardPaymentsRouter,
    };

    await louezDb.db.insert(louezDb.users).values({ id: OWNER, email: "owner@ra.test" });
    await louezDb.db.insert(louezDb.stores).values([
      { id: STORE, userId: OWNER, name: "A store", slug: "ra-store-a", settings },
      { id: OTHER_STORE, userId: OWNER, name: "B store", slug: "ra-store-b", settings },
    ]);
    await louezDb.db.insert(louezDb.storeMembers).values([
      { storeId: STORE, userId: OWNER, role: "owner" },
      { storeId: OTHER_STORE, userId: OWNER, role: "owner" },
    ]);
    await louezDb.db.insert(louezDb.customers).values([
      {
        id: CUSTOMER,
        storeId: STORE,
        email: "ada@ra.test",
        firstName: "Ada",
        lastName: "Lovelace",
      },
      {
        id: OTHER_CUSTOMER,
        storeId: OTHER_STORE,
        email: "grace@ra.test",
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
    events.length = 0;
    await louezDb.db.delete(louezDb.apiOperations);
    await louezDb.db.delete(louezDb.paymentRefundOperations);
    await louezDb.db.delete(louezDb.paymentRequests);
    await louezDb.db.delete(louezDb.payments);
    await louezDb.db.delete(louezDb.reservationActivity);
    await louezDb.db.delete(louezDb.reservationItems);
    await louezDb.db.delete(louezDb.reservations);
    await louezDb.db.delete(louezDb.products);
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
  const reservationsWrite: Permissions = {
    reservations: "write",
    products: "read",
    customers: "read",
    payments: "read",
    categories: "read",
    analytics: "read",
    settings: "read",
  };

  async function apiKey(permissions: Permissions = reservationsWrite): Promise<BaseContext> {
    const created = await apiKeys.createApiKey({
      db: louezDb.db,
      storeId: STORE,
      userId: OWNER,
      name: "Archive agent",
      permissions,
    });
    return {
      headers: new Headers({ authorization: `Bearer ${created.key}` }),
      transport: "openapi",
      ports,
      receipt: {},
    };
  }

  type Routers = typeof routers;
  /** A router's procedures, called as its transport calls them. */
  const reservations = (context = session()) =>
    orpc.createRouterClient(routers.reservations, {
      context,
      path: ["dashboard", "reservations"],
    }) as RouterClient<Routers["reservations"]>;
  const products = (context = session()) =>
    orpc.createRouterClient(routers.products, {
      context,
      path: ["dashboard", "products"],
    }) as RouterClient<Routers["products"]>;
  const search = (context = session()) =>
    orpc.createRouterClient(routers.search, {
      context,
      path: ["dashboard", "search"],
    }) as RouterClient<Routers["search"]>;
  const analytics = (context = session()) =>
    orpc.createRouterClient(routers.analytics, {
      context,
      path: ["dashboard", "analytics"],
    }) as RouterClient<Routers["analytics"]>;
  const paymentsClient = (context = session()) =>
    orpc.createRouterClient(routers.payments, {
      context,
      path: ["dashboard", "payments"],
    }) as RouterClient<Routers["payments"]>;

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
    return caught as { data: { code: string; details?: Record<string, unknown> } };
  }

  // --- Fixtures -------------------------------------------------------------

  let counter = 0;
  const nextId = (prefix: string) => `${prefix}_${String(++counter).padStart(14, "0")}`;

  async function product() {
    const id = nextId("ra_prd");
    await louezDb.db.insert(louezDb.products).values({
      id,
      storeId: STORE,
      name: `Kayak ${id}`,
      price: "10.00",
      pricingMode: "day",
      quantity: 3,
    });
    return id;
  }

  async function reservation(
    status: Status,
    options: {
      store?: string;
      number?: string;
      start?: Date;
      end?: Date;
      totalAmount?: string;
      productId?: string;
      depositStatus?: "pending" | "authorized" | "released" | "captured";
      depositAuthorizationExpiresAt?: Date | null;
    } = {},
  ) {
    const id = nextId("ra_res");
    const store = options.store ?? STORE;
    // A fixture, so it may start in any status.
    await louezDb.db.insert(louezDb.reservations).values({
      id,
      storeId: store,
      customerId: store === STORE ? CUSTOMER : OTHER_CUSTOMER,
      number: options.number ?? id,
      status,
      startDate: options.start ?? START,
      endDate: options.end ?? END,
      subtotalAmount: options.totalAmount ?? "70.00",
      depositAmount: "50.00",
      totalAmount: options.totalAmount ?? "70.00",
      currency: "EUR",
      source: "manual",
      depositStatus: options.depositStatus ?? "pending",
      depositAuthorizationExpiresAt: options.depositAuthorizationExpiresAt ?? null,
    });
    if (options.productId) {
      await louezDb.db.insert(louezDb.reservationItems).values({
        id: nextId("ra_itm"),
        reservationId: id,
        productId: options.productId,
        quantity: 1,
        unitPrice: "70.00",
        depositPerUnit: "50.00",
        totalPrice: "70.00",
        productSnapshot: { name: "Kayak", description: null, images: [] },
      });
    }
    return id;
  }

  async function payment(
    reservationId: string,
    values: {
      type: "rental" | "deposit" | "deposit_return" | "deposit_hold" | "damage";
      amount: string;
      status?: "pending" | "completed" | "authorized";
      method?: "cash" | "stripe";
      refundOfPaymentId?: string;
      stripeRefundId?: string;
    },
  ) {
    const id = nextId("ra_pay");
    await louezDb.db.insert(louezDb.payments).values({
      id,
      reservationId,
      amount: values.amount,
      type: values.type,
      method: values.method ?? "cash",
      status: values.status ?? "completed",
      currency: "EUR",
      refundOfPaymentId: values.refundOfPaymentId ?? null,
      stripeRefundId: values.stripeRefundId ?? null,
      paidAt: new Date("2030-06-01T10:00:00Z"),
    });
    return id;
  }

  /** A completed rental, paid in full: nothing keeps it out of the archive. */
  async function settled(options: Parameters<typeof reservation>[1] = {}) {
    const id = await reservation("completed", options);
    await payment(id, { type: "rental", amount: options.totalAmount ?? "70.00" });
    return id;
  }

  async function refundOperation(
    reservationId: string,
    paymentId: string,
    status: "requested" | "unresolved" | "pending" | "succeeded" | "failed",
  ) {
    await louezDb.db.insert(louezDb.paymentRefundOperations).values({
      id: nextId("ra_rfd"),
      storeId: STORE,
      reservationId,
      paymentId,
      stripeAccountId: "acct_test",
      stripeChargeId: `ch_${paymentId}`,
      amountMinor: 1000,
      currency: "EUR",
      refundType: "rental",
      reason: "requested_by_customer",
      status,
    });
  }

  async function paymentRequest(reservationId: string, expiresAt: Date) {
    await louezDb.db.insert(louezDb.paymentRequests).values({
      id: nextId("ra_req"),
      storeId: STORE,
      reservationId,
      token: nextId("token"),
      amount: "30.00",
      currency: "EUR",
      description: "Damaged paddle",
      type: "custom",
      status: "pending",
      expiresAt,
    });
  }

  async function rowOf(id: string) {
    const [row] = await louezDb.db
      .select({
        status: louezDb.reservations.status,
        archivedAt: louezDb.reservations.archivedAt,
      })
      .from(louezDb.reservations)
      .where(orm.eq(louezDb.reservations.id, id));
    return row;
  }

  async function updatedAtOf(id: string) {
    const [row] = await louezDb.db
      .select({ updatedAt: louezDb.reservations.updatedAt })
      .from(louezDb.reservations)
      .where(orm.eq(louezDb.reservations.id, id));
    return row?.updatedAt;
  }

  async function activityOf(id: string) {
    return (
      louezDb.db
        .select({
          activityType: louezDb.reservationActivity.activityType,
          userId: louezDb.reservationActivity.userId,
          metadata: louezDb.reservationActivity.metadata,
        })
        .from(louezDb.reservationActivity)
        .where(orm.eq(louezDb.reservationActivity.reservationId, id))
        // Written within the same second here: "archived" sorts before "restored".
        .orderBy(louezDb.reservationActivity.createdAt, louezDb.reservationActivity.activityType)
    );
  }

  /** Every row of money about the reservation, as stored. */
  async function moneyOf(id: string) {
    const [paymentRows, operations, requests] = await Promise.all([
      louezDb.db
        .select()
        .from(louezDb.payments)
        .where(orm.eq(louezDb.payments.reservationId, id))
        .orderBy(louezDb.payments.id),
      louezDb.db
        .select()
        .from(louezDb.paymentRefundOperations)
        .where(orm.eq(louezDb.paymentRefundOperations.reservationId, id))
        .orderBy(louezDb.paymentRefundOperations.id),
      louezDb.db
        .select()
        .from(louezDb.paymentRequests)
        .where(orm.eq(louezDb.paymentRequests.reservationId, id))
        .orderBy(louezDb.paymentRequests.id),
    ]);
    return { paymentRows, operations, requests };
  }

  const blockersOf = (refusal: { data: { details?: Record<string, unknown> } }) =>
    refusal.data.details?.blockers;

  // --- Which reservations enter the archive ---------------------------------

  test("each closed status is archived as it is, and restored as it was", async () => {
    const completed = await settled();
    const closed = await Promise.all(
      (["cancelled", "rejected", "declined"] as const).map((status) => reservation(status)),
    );
    for (const id of [completed, ...closed]) {
      const before = await rowOf(id);
      const updatedAt = await updatedAtOf(id);
      const archived = await reservations().archive({ id });
      assert.equal(archived.changed, true);
      assert.ok(archived.archivedAt instanceof Date);
      assert.equal(archived.archivedAt.getTime() % 1000, 0, "stored to the second");
      assert.equal(archived.status, before?.status, "the status stays");
      assert.ok(archived.links.dashboard.includes(id));

      const stored = await rowOf(id);
      assert.equal(stored?.status, before?.status);
      assert.deepEqual(stored?.archivedAt, archived.archivedAt);

      const again = await reservations().archive({ id });
      assert.equal(again.changed, false, "an archived reservation is answered as it is");
      assert.deepEqual(again.archivedAt, archived.archivedAt);

      const restored = await reservations().restore({ id });
      assert.equal(restored.changed, true);
      assert.equal(restored.archivedAt, null);
      assert.equal(restored.status, before?.status, "it comes back with its status");
      assert.deepEqual(await rowOf(id), { status: before?.status, archivedAt: null });

      const notArchived = await reservations().restore({ id });
      assert.equal(notArchived.changed, false);
      // Nothing of the booking changed: its stored contract, dated against it, stays current.
      assert.deepEqual(await updatedAtOf(id), updatedAt);

      assert.deepEqual(
        (await activityOf(id)).map(({ activityType, userId, metadata }) => ({
          activityType,
          userId,
          metadata,
        })),
        [
          {
            activityType: "archived",
            userId: OWNER,
            metadata: { actor: "store_user", status: before?.status },
          },
          {
            activityType: "restored",
            userId: OWNER,
            metadata: { actor: "store_user", status: before?.status },
          },
        ],
        "one history line each way, none for a call that changed nothing",
      );
    }
    assert.deepEqual(
      events.map((event) => event.type),
      Array.from({ length: 8 }, () => "reservation.archiveChanged"),
    );
  });

  test("an open reservation is refused, and nothing is written", async () => {
    for (const status of ["pending", "quote", "confirmed", "ongoing"] as const) {
      const id = await reservation(status);
      await payment(id, { type: "rental", amount: "70.00" });
      const refusal = await rejects(reservations().archive({ id }), "RESERVATION_NOT_ARCHIVABLE");
      assert.deepEqual(blockersOf(refusal), ["open_status"], status);
      assert.equal(refusal.data.details?.status, status);
      assert.deepEqual(await rowOf(id), { status, archivedAt: null });
      assert.deepEqual(await activityOf(id), []);
      const detail = await reservations().get({ id });
      assert.deepEqual(detail.archiveBlockers, ["open_status"]);
    }
    assert.deepEqual(events, []);
  });

  // --- Money keeps it out ---------------------------------------------------

  test("a completed rental not fully paid stays out, as does money asked and not received", async () => {
    const partly = await reservation("completed");
    await payment(partly, { type: "rental", amount: "20.00" });
    // A damage fee paid is no payment of the rental.
    await payment(partly, { type: "damage", amount: "50.00" });
    const refusal = await rejects(
      reservations().archive({ id: partly }),
      "RESERVATION_NOT_ARCHIVABLE",
    );
    assert.deepEqual(blockersOf(refusal), ["balance_due"]);
    assert.equal(
      (refusal as unknown as { data: { i18nKey: string } }).data.i18nKey,
      "errors.reservationArchiveBalanceDue",
    );
    assert.deepEqual((await reservations().get({ id: partly })).archiveBlockers, ["balance_due"]);
    // A refund of the rental takes back what it paid.
    const paidInFull = await reservation("completed");
    const paid = await payment(paidInFull, { type: "rental", amount: "70.00" });
    await payment(paidInFull, { type: "rental", amount: "10.00", refundOfPaymentId: paid });
    await rejects(reservations().archive({ id: paidInFull }), "RESERVATION_NOT_ARCHIVABLE");

    await payment(partly, { type: "rental", amount: "50.00" });
    assert.equal((await reservations().archive({ id: partly })).changed, true);

    // An open payment request: the store asked for money it has not received.
    const asked = await settled();
    await paymentRequest(asked, FUTURE);
    assert.deepEqual(
      blockersOf(
        await rejects(reservations().archive({ id: asked }), "RESERVATION_NOT_ARCHIVABLE"),
      ),
      ["balance_due"],
    );
    const expired = await settled();
    await paymentRequest(expired, PAST);
    assert.equal((await reservations().archive({ id: expired })).changed, true);

    // A cancelled reservation owes no rental: its unpaid total keeps nothing out.
    const cancelled = await reservation("cancelled");
    assert.deepEqual((await reservations().get({ id: cancelled })).archiveBlockers, []);
    assert.equal((await reservations().archive({ id: cancelled })).changed, true);
  });

  test("a deposit held, as money or on a card, or an authorization not settled, keeps it out", async () => {
    const cash = await settled();
    const deposit = await payment(cash, { type: "deposit", amount: "50.00" });
    await payment(cash, { type: "deposit_return", amount: "20.00", refundOfPaymentId: deposit });
    assert.deepEqual(
      blockersOf(await rejects(reservations().archive({ id: cash }), "RESERVATION_NOT_ARCHIVABLE")),
      ["deposit_held"],
    );
    await payment(cash, { type: "deposit_return", amount: "30.00", refundOfPaymentId: deposit });
    assert.equal((await reservations().archive({ id: cash })).changed, true);

    const authorized = await settled({
      depositStatus: "authorized",
      depositAuthorizationExpiresAt: FUTURE,
    });
    assert.deepEqual(
      blockersOf(
        await rejects(reservations().archive({ id: authorized }), "RESERVATION_NOT_ARCHIVABLE"),
      ),
      ["deposit_held"],
    );
    // An authorization past its expiry holds nothing on the card any more.
    const lapsed = await settled({
      depositStatus: "authorized",
      depositAuthorizationExpiresAt: PAST,
    });
    assert.equal((await reservations().archive({ id: lapsed })).changed, true);

    const attempt = await settled({ depositStatus: "released" });
    await payment(attempt, {
      type: "deposit_hold",
      amount: "50.00",
      status: "pending",
      method: "stripe",
    });
    assert.deepEqual(
      blockersOf(
        await rejects(reservations().archive({ id: attempt }), "RESERVATION_NOT_ARCHIVABLE"),
      ),
      ["deposit_held"],
    );

    // A PaymentIntent handed to the customer on the store's authorize-deposit page
    // (apps/web lib/reservations/deposit-hold-writes.ts), which they may still confirm.
    const customerIntent = await settled();
    const intentLine = nextId("ra_act");
    await louezDb.db.insert(louezDb.reservationActivity).values({
      id: intentLine,
      reservationId: customerIntent,
      activityType: "payment_initiated",
      metadata: {
        kind: "deposit_customer_intent",
        paymentIntentId: "pi_ra_customer",
        stripeAccountId: "acct_test",
        amount: 50,
        currency: "EUR",
      },
      createdAt: new Date(),
    });
    assert.deepEqual(
      blockersOf(
        await rejects(reservations().archive({ id: customerIntent }), "RESERVATION_NOT_ARCHIVABLE"),
      ),
      ["deposit_held"],
    );
    // Past the life of its page.
    await louezDb.db
      .update(louezDb.reservationActivity)
      .set({ createdAt: new Date(Date.now() - 8 * 86_400_000) })
      .where(orm.eq(louezDb.reservationActivity.id, intentLine));
    assert.equal((await reservations().archive({ id: customerIntent })).changed, true);
  });

  test("a refund on its way keeps it out until it has its outcome", async () => {
    const online = await settled();
    const [charge] = (await moneyOf(online)).paymentRows;
    assert.ok(charge);
    for (const status of ["requested", "unresolved", "pending"] as const) {
      await louezDb.db.delete(louezDb.paymentRefundOperations);
      await refundOperation(online, charge.id, status);
      assert.deepEqual(
        blockersOf(
          await rejects(reservations().archive({ id: online }), "RESERVATION_NOT_ARCHIVABLE"),
        ),
        ["refund_pending"],
        status,
      );
    }
    await louezDb.db.delete(louezDb.paymentRefundOperations);
    await refundOperation(online, charge.id, "failed");
    assert.equal((await reservations().archive({ id: online })).changed, true);

    // A rental extension refunds its payment through its own attempt.
    const extended = await settled();
    await louezDb.db.insert(louezDb.reservationActivity).values({
      id: nextId("ra_act"),
      reservationId: extended,
      activityType: "modified",
      metadata: { kind: "rental_extension", status: "refund_pending" },
    });
    assert.deepEqual(
      blockersOf(
        await rejects(reservations().archive({ id: extended }), "RESERVATION_NOT_ARCHIVABLE"),
      ),
      ["refund_pending"],
    );

    // Every reason at once, in their order.
    const everything = await reservation("ongoing", { depositStatus: "authorized" });
    const paid = await payment(everything, { type: "rental", amount: "10.00" });
    await refundOperation(everything, paid, "requested");
    assert.deepEqual(
      blockersOf(
        await rejects(reservations().archive({ id: everything }), "RESERVATION_NOT_ARCHIVABLE"),
      ),
      ["open_status", "deposit_held", "refund_pending"],
    );
  });

  test("neither way writes, moves or removes money", async () => {
    const id = await reservation("completed");
    const rental = await payment(id, { type: "rental", amount: "70.00" });
    const deposit = await payment(id, { type: "deposit", amount: "50.00" });
    await payment(id, { type: "deposit_return", amount: "50.00", refundOfPaymentId: deposit });
    await refundOperation(id, rental, "succeeded");
    await paymentRequest(id, PAST);
    const before = await moneyOf(id);

    await reservations().archive({ id });
    assert.deepEqual(await moneyOf(id), before);
    await reservations().restore({ id });
    assert.deepEqual(await moneyOf(id), before);
  });

  test("the archive decides under the reservation's lock, after a refund asked meanwhile", async () => {
    const id = await settled();
    const [charge] = (await moneyOf(id)).paymentRows;
    assert.ok(charge);
    // A refund's request holds the reservation's lock while it records its operation.
    const [outcome] = await raceOnOpenTransaction(
      database,
      async (holder) => {
        await holder.query("SELECT id FROM reservations WHERE id = ? FOR UPDATE", [id]);
        await holder.query(
          `INSERT INTO payment_refund_operations
             (id, store_id, reservation_id, payment_id, stripe_account_id, stripe_charge_id,
              amount_minor, currency, refund_type, reason, status)
           VALUES (?, ?, ?, ?, 'acct_test', 'ch_race', 700, 'EUR', 'rental', 'requested_by_customer', 'requested')`,
          [nextId("ra_rfd"), STORE, id, charge.id],
        );
      },
      [
        () =>
          reservations()
            .archive({ id })
            .then(
              () => null,
              (error: unknown) => error,
            ),
      ],
    );
    const { data } = outcome as { data?: { code?: string; details?: Record<string, unknown> } };
    assert.equal(data?.code, "RESERVATION_NOT_ARCHIVABLE");
    assert.deepEqual(data?.details?.blockers, ["refund_pending"]);
    assert.equal((await rowOf(id))?.archivedAt, null);
  });

  // --- Who may write it -----------------------------------------------------

  test("only a caller who may write reservations, and only in its own store", async () => {
    const id = await settled();
    const reader = await apiKey({ ...reservationsWrite, reservations: "read" });
    await rejects(reservations(reader).archive({ id }), "PERMISSION_DENIED");
    await rejects(reservations(reader).restore({ id }), "PERMISSION_DENIED");

    // Another store's session, and another store's reservation for this store's key.
    await rejects(reservations(session(OTHER_STORE)).archive({ id }), "RESERVATION_NOT_FOUND");
    const elsewhere = await reservation("completed", { store: OTHER_STORE, totalAmount: "0.00" });
    const writer = await apiKey();
    await rejects(reservations(writer).archive({ id: elsewhere }), "RESERVATION_NOT_FOUND");
    assert.equal((await rowOf(elsewhere))?.archivedAt, null);
    assert.equal((await rowOf(id))?.archivedAt, null);

    const archived = await reservations(writer).archive({ id });
    assert.equal(archived.changed, true);
    assert.deepEqual(
      (await activityOf(id)).map((entry) => entry.metadata),
      [{ actor: "api", status: "completed" }],
    );
  });

  // --- Where archived reservations are left out, and where they are read ------

  test("the daily list, the calendar and the planning leave archived reservations out", async () => {
    const productId = await product();
    const archived = await settled({ number: "2030-0001", productId });
    const active = await reservation("confirmed", { number: "2030-0002", productId });
    const archivedCancelled = await reservation("cancelled", { number: "2030-0003", productId });
    await reservations().archive({ id: archived });
    await reservations().archive({ id: archivedCancelled });

    const daily = await reservations().list({ archived: "exclude" });
    assert.deepEqual(
      daily.items.map((item) => item.id),
      [active],
    );
    assert.equal(daily.counts.completed, 0, "the tabs count what the list holds");
    assert.equal(daily.counts.cancelled, 0);
    const dailyCompleted = await reservations().list({
      archived: "exclude",
      status: "completed",
    });
    assert.equal(dailyCompleted.totalCount, 0);
    const dailySearch = await reservations().list({ archived: "exclude", search: "2030-0001" });
    assert.equal(dailySearch.totalCount, 0, "a search of the daily list stays out of the archive");

    const window = { from: new Date("2030-05-01T00:00:00Z"), to: new Date("2030-07-01T00:00:00Z") };
    const calendar = await reservations().listCalendarPeriod(window);
    assert.deepEqual(
      calendar.items.map((item) => item.id),
      [active],
    );
    const planning = await reservations().getPlanningTimeline(window);
    assert.deepEqual(
      planning.items.map((item) => item.id),
      [active],
    );
    const timeline = await products().getReservationTimeline({ id: productId, ...window });
    assert.deepEqual(
      timeline.reservations.map((entry) => entry.id),
      [active],
    );

    // Restored, it is back in each of them.
    await reservations().restore({ id: archived });
    const back = await reservations().listCalendarPeriod(window);
    assert.deepEqual(back.items.map((item) => item.id).sort(), [active, archived].sort());
    assert.equal((await reservations().list({ archived: "exclude" })).counts.completed, 1);
  });

  test("the archive lists them all, searched and by the year the rental starts", async () => {
    const firstOfJanuary = await settled({
      number: "2030-0010",
      // 1 January 2030 at 09:00 in Auckland.
      start: new Date("2029-12-31T20:00:00Z"),
      end: new Date("2030-01-02T20:00:00Z"),
    });
    const lateDecember = await settled({
      number: "2029-0099",
      // 31 December 2029 at 10:00 in Auckland.
      start: new Date("2029-12-30T21:00:00Z"),
      end: new Date("2029-12-31T21:00:00Z"),
    });
    const declined = await reservation("declined", {
      number: "2031-0001",
      start: new Date("2031-03-01T09:00:00Z"),
      end: new Date("2031-03-02T09:00:00Z"),
    });
    const notArchived = await settled({ number: "2030-0011" });
    // Before the first year the list's `year` takes: never offered.
    const longAgo = await settled({
      number: "1999-0001",
      start: new Date("1999-06-01T09:00:00Z"),
      end: new Date("1999-06-02T09:00:00Z"),
    });
    for (const id of [firstOfJanuary, lateDecember, declined, longAgo]) {
      await reservations().archive({ id });
    }

    const archive = await reservations().list({ archived: "only" });
    assert.deepEqual(
      archive.items.map((item) => item.id).sort(),
      [firstOfJanuary, lateDecember, declined, longAgo].sort(),
      "closed statuses too, without asking for them",
    );
    for (const item of archive.items) assert.ok(item.archivedAt instanceof Date);

    const in2030 = await reservations().list({ archived: "only", year: 2030 });
    assert.deepEqual(
      in2030.items.map((item) => item.id),
      [firstOfJanuary],
      "the year is the store's",
    );
    const in2029 = await reservations().list({ archived: "only", year: 2029 });
    assert.deepEqual(
      in2029.items.map((item) => item.id),
      [lateDecember],
    );

    const byNumber = await reservations().list({ archived: "only", search: "2029-00" });
    assert.deepEqual(
      byNumber.items.map((item) => item.id),
      [lateDecember],
    );
    const byName = await reservations().list({ archived: "only", search: "Ada Love" });
    assert.equal(byName.totalCount, 4);

    // Every reservation, archived or not, by default: the API's list as it was.
    const all = await reservations().list({ status: "completed" });
    assert.deepEqual(
      all.items.map((item) => item.id).sort(),
      [firstOfJanuary, lateDecember, longAgo, notArchived].sort(),
    );
    assert.equal(all.items.find((item) => item.id === notArchived)?.archivedAt, null);

    assert.deepEqual(
      await reservationsService.listArchivedReservationYears({
        storeId: STORE,
        testReservations: true,
        timezone: TIMEZONE,
      }),
      [2031, 2030, 2029],
    );
    // The archive's year filter, as the dashboard and every transport read it.
    assert.deepEqual(await reservations().listArchiveYears({}), {
      years: [2031, 2030, 2029],
      timezone: TIMEZONE,
    });
    assert.deepEqual(await reservations(await apiKey()).listArchiveYears({}), {
      years: [2031, 2030, 2029],
      timezone: TIMEZONE,
    });
    assert.deepEqual(
      await reservationsService.listArchivedReservationYears({
        storeId: STORE,
        testReservations: true,
        timezone: "UTC",
      }),
      [2031, 2029],
      "in UTC both late-December rentals start in 2029, and no archived rental in 2030",
    );
    assert.deepEqual(
      await reservationsService.listArchivedReservationYears({
        storeId: OTHER_STORE,
        testReservations: true,
        timezone: TIMEZONE,
      }),
      [],
    );
  });

  test("a caller who may not read payments learns nothing of the money, and does not archive", async () => {
    const owing = await reservation("completed");
    const [charge] = (await moneyOf(owing)).paymentRows;
    assert.equal(charge, undefined);
    const refunding = await settled();
    const [paid] = (await moneyOf(refunding)).paymentRows;
    assert.ok(paid);
    await refundOperation(refunding, paid.id, "pending");
    const open = await reservation("ongoing");

    const noPayments = await apiKey({ ...reservationsWrite, payments: "none" });
    for (const id of [owing, refunding]) {
      assert.deepEqual((await reservations(noPayments).get({ id })).archiveBlockers, []);
      // The dashboard, which reads payments, says why.
      assert.notDeepEqual((await reservations().get({ id })).archiveBlockers, []);
    }
    assert.deepEqual((await reservations(noPayments).get({ id: open })).archiveBlockers, [
      "open_status",
    ]);
    const refused = await rejects(
      reservations(noPayments).archive({ id: refunding }),
      "PERMISSION_DENIED",
    );
    assert.deepEqual(refused.data.details, { required: "payments:read" });
    assert.equal((await rowOf(refunding))?.archivedAt, null);

    // Restoring tells nothing of the money: it needs no payments.
    const closed = await reservation("cancelled");
    await reservations().archive({ id: closed });
    assert.equal((await reservations(noPayments).restore({ id: closed })).changed, true);
  });

  test("a payment of an archived reservation is not deleted until it is restored", async () => {
    const id = await settled();
    const [paid] = (await moneyOf(id)).paymentRows;
    assert.ok(paid);
    await reservations().archive({ id });

    await rejects(paymentsClient().delete({ paymentId: paid.id }), "RESERVATION_ARCHIVED");
    assert.equal((await moneyOf(id)).paymentRows.length, 1, "the payment stays");

    await reservations().restore({ id });
    await paymentsClient().delete({ paymentId: paid.id });
    assert.equal((await moneyOf(id)).paymentRows.length, 0);
    assert.deepEqual((await reservations().get({ id })).archiveBlockers, ["balance_due"]);
  });

  test("an archived reservation stays read by the API, the search, the statistics and its detail", async () => {
    const id = await settled({ number: "2030-0042" });
    const before = await analytics().getDashboardStats({});
    await reservations().archive({ id });

    const agent = await apiKey();
    const read = await reservations(agent).get({ id });
    assert.ok(read.archivedAt instanceof Date);
    assert.deepEqual(read.archiveBlockers, []);
    assert.equal(read.status, "completed");
    assert.equal(read.totalAmount, "70.00");
    assert.equal(read.rentalPaid, "70.00");
    assert.equal(read.payments.length, 1, "its payments are all there");

    const listed = await reservations(agent).list({ archived: "only" });
    assert.deepEqual(
      listed.items.map((item) => item.id),
      [id],
    );

    const found = await search().global({ query: "2030-0042" });
    assert.deepEqual(
      found.reservations.map((hit) => hit.id),
      [id],
    );

    const after = await analytics().getDashboardStats({});
    assert.equal(after.revenue.allTime, before.revenue.allTime, "its revenue still counts");
    assert.equal(after.reservations.completed, before.reservations.completed);
    assert.equal(after.reservations.total, before.reservations.total);
  });
});

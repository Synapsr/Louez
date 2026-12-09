import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { after, before, beforeEach, describe, mock, test } from "node:test";

import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";

import type { RouterClient } from "@orpc/server";

import type { BaseContext } from "../../context";
import type { ApiEvent } from "../../platform/ports";

import { createMemoryStorage } from "../../platform/memory-storage";
import { createTestNewStores } from "../../platform/test-new-stores";
import { createTestUrls } from "../../platform/test-urls";

process.env.AUTH_SECRET ??= "reservation-returns-test-secret";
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
          return id ? { user: { id, email: `${id}@pr.test` } } : null;
        },
      },
    },
  },
});

// Partial returns through `reservations.recordReturn`, `cancelReturn` and
// `listReturns` on the database: the stock each return frees and when, the
// lines' limits, the undo against stock booked since, the customer's one
// receipt per action, and the price, the deposit and the full return left as
// they were.

const OWNER = "pr_owner_user_000001";
const STORE = "pr_store_a_000000001";
const CUSTOMER = "pr_customer_00000001";

const START = new Date("2030-06-01T08:00:00.000Z");
const END = new Date("2030-06-03T18:00:00.000Z");
const at = (iso: string) => new Date(iso);

describe("partial returns (database)", { skip: skipWithoutTestDatabase() }, () => {
  let database: TestDatabase;
  let louezDb: typeof import("@louez/db");
  let orpc: typeof import("@orpc/server");
  let orm: typeof import("drizzle-orm");
  let apiKeys: typeof import("../../services/api-keys");
  let inventory: typeof import("../../services/reservation-inventory");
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

  const baseSettings = {
    reservationMode: "request" as const,
    currency: "EUR",
    pendingBlocksAvailability: true,
    advanceNoticeMinutes: 0,
    minRentalMinutes: 0,
    turnoverBufferMinutes: 0,
  };

  before(async () => {
    database = await createTestDatabase("api_reservation_returns");
    louezDb = await import("@louez/db");
    orpc = await import("@orpc/server");
    orm = await import("drizzle-orm");
    apiKeys = await import("../../services/api-keys");
    inventory = await import("../../services/reservation-inventory");
    ({ dashboardReservationsRouter: router } = await import("./reservations"));

    await louezDb.db.insert(louezDb.users).values({ id: OWNER, email: "owner@pr.test" });
    await louezDb.db.insert(louezDb.stores).values({
      id: STORE,
      userId: OWNER,
      name: "Chairs",
      slug: "pr-store",
      settings: baseSettings,
    });
    await louezDb.db
      .insert(louezDb.storeMembers)
      .values({ storeId: STORE, userId: OWNER, role: "owner" });
    await louezDb.db.insert(louezDb.customers).values({
      id: CUSTOMER,
      storeId: STORE,
      email: "ada@pr.test",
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
      louezDb.apiHandoffs,
      louezDb.payments,
      louezDb.reservationActivity,
      louezDb.reservationItemReturnUnits,
      louezDb.reservationItemReturns,
      louezDb.reservationItemUnits,
      louezDb.reservationItems,
      louezDb.reservations,
      louezDb.productUnitEvents,
      louezDb.productUnitDowntimes,
      louezDb.productUnits,
      louezDb.products,
    ]) {
      await louezDb.db.delete(table);
    }
    await setStore({}, null);
  });

  async function setStore(extra: Record<string, unknown>, customerNotificationSettings: unknown) {
    await louezDb.db
      .update(louezDb.stores)
      .set({
        settings: { ...baseSettings, ...extra } as never,
        customerNotificationSettings: customerNotificationSettings as never,
      })
      .where(orm.eq(louezDb.stores.id, STORE));
  }

  // --- Callers ------------------------------------------------------------------

  function session(): BaseContext {
    return {
      headers: new Headers({ [SESSION_HEADER]: OWNER, cookie: `louez_active_store=${STORE}` }),
      transport: "rpc",
      ports,
      receipt: {},
    };
  }

  async function agentKey(products: "read" | "write" = "read") {
    const created = await apiKeys.createApiKey({
      db: louezDb.db,
      storeId: STORE,
      userId: OWNER,
      name: "Returns agent",
      permissions: {
        reservations: "write",
        products,
        customers: "read",
        categories: "read",
        payments: "read",
        analytics: "read",
        settings: "read",
      },
    });
    await louezDb.db
      .update(louezDb.apiKeys)
      .set({ confirmSensitive: false })
      .where(orm.eq(louezDb.apiKeys.id, created.id));
    return (idempotencyKey: string): BaseContext => ({
      headers: new Headers({
        authorization: `Bearer ${created.key}`,
        "idempotency-key": idempotencyKey,
      }),
      transport: "openapi",
      ports,
      receipt: {},
    });
  }

  type Client = RouterClient<typeof router>;
  const client = (context: BaseContext) =>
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
    return caught as { data: { code: string; details?: Record<string, unknown> } };
  }

  // --- Fixtures -------------------------------------------------------------------

  let counter = 0;
  const nextId = (prefix: string) => `${prefix}_${String(++counter).padStart(12, "0")}`;

  async function product(
    options: {
      quantity?: number;
      trackUnits?: boolean;
      stockKind?: "returnable" | "consumable";
    } = {},
  ) {
    const id = nextId("pr_prd");
    await louezDb.db.insert(louezDb.products).values({
      id,
      storeId: STORE,
      name: `Chair ${id}`,
      price: "10.00",
      pricingMode: "day",
      stockKind: options.stockKind ?? "returnable",
      quantity: options.quantity ?? 5,
      trackUnits: options.trackUnits ?? false,
    });
    return id;
  }

  async function unit(productId: string, identifier: string) {
    const id = nextId("pr_unt");
    await louezDb.db.insert(louezDb.productUnits).values({ id, productId, identifier });
    return id;
  }

  /** A reservation, as a fixture may write one: its lines and their units. */
  async function book(
    lines: Array<{ productId: string; quantity: number; unitIds?: string[] }>,
    options: { status?: "confirmed" | "ongoing"; start?: Date; end?: Date } = {},
  ) {
    const id = nextId("pr_res");
    await louezDb.db.insert(louezDb.reservations).values({
      id,
      storeId: STORE,
      customerId: CUSTOMER,
      number: id.slice(-6),
      status: options.status ?? "ongoing",
      startDate: options.start ?? START,
      endDate: options.end ?? END,
      subtotalAmount: "150.00",
      depositAmount: "300.00",
      totalAmount: "150.00",
      depositStatus: "authorized",
      currency: "EUR",
      locale: "fr",
      source: "manual",
    });
    const items: string[] = [];
    for (const [index, line] of lines.entries()) {
      const itemId = nextId("pr_itm");
      items.push(itemId);
      await louezDb.db.insert(louezDb.reservationItems).values({
        id: itemId,
        reservationId: id,
        productId: line.productId,
        quantity: line.quantity,
        unitPrice: "10.00",
        depositPerUnit: "60.00",
        totalPrice: (10 * line.quantity).toFixed(2),
        productSnapshot: { name: `Line ${index + 1}`, description: null, images: [] },
        createdAt: new Date(START.getTime() - 60_000 + index * 1000),
      });
      for (const unitId of line.unitIds ?? []) {
        await louezDb.db.insert(louezDb.reservationItemUnits).values({
          id: nextId("pr_riu"),
          reservationItemId: itemId,
          productUnitId: unitId,
          identifierSnapshot: `unit ${unitId.slice(-3)}`,
        });
      }
    }
    return { id, items };
  }

  /** Dates a return to an instant of the test's window: the writer dates it now. */
  async function dateReturn(returnId: string, returnedAt: Date) {
    await louezDb.db
      .update(louezDb.reservationItemReturns)
      .set({ returnedAt })
      .where(orm.eq(louezDb.reservationItemReturns.id, returnId));
  }

  /**
   * What the stock gives a booking of `quantity` over a window, as every writer
   * checks it (`reserveInventory`): the quantity it can serve.
   */
  async function freeOver(productId: string, window: { start: Date; end: Date }, quantity = 5) {
    return louezDb.db.transaction(async (tx) => {
      const store = await tx.query.stores.findFirst({
        where: orm.eq(louezDb.stores.id, STORE),
        columns: { settings: true },
      });
      const lockedProductsById = await inventory.lockReservationProducts(tx, STORE, [productId]);
      const check = await inventory.reserveInventory({
        tx,
        storeId: STORE,
        lockedProductsById,
        lines: [{ productId, quantity, pooled: true }],
        window,
        turnoverBufferMinutes: store?.settings?.turnoverBufferMinutes ?? 0,
        blockingStatuses: ["pending", "confirmed", "ongoing"],
        skipRequiredAccessoryCheck: true,
        onShortfall: "collect",
      });
      assert.ok(check.ok, "the check runs");
      return check.shortfalls[0]?.available ?? quantity;
    });
  }

  const partialEmails = () =>
    louezDb.db
      .select({ id: louezDb.apiEffects.id, payload: louezDb.apiEffects.payload })
      .from(louezDb.apiEffects)
      .where(orm.eq(louezDb.apiEffects.type, "reservation.partialReturnEmail"));

  // --- 1. Successive returns of a bulk line ----------------------------------------

  test("five chairs come back three then two: each return frees its stock from its own time plus the buffer, and a sixth is refused", async () => {
    await setStore({ turnoverBufferMinutes: 60 }, null);
    const chairs = await product({ quantity: 5 });
    const { id, items } = await book([{ productId: chairs, quantity: 5 }]);
    const line = items[0]!;

    const first = await client(session()).recordReturn({
      id,
      lines: [{ reservationItemId: line, quantity: 3 }],
      notifyCustomer: false,
    });
    assert.equal(first.recorded.length, 1);
    assert.deepEqual(
      first.lines.map((entry) => [entry.returned, entry.outstanding]),
      [[3, 2]],
    );
    await dateReturn(first.recorded[0]!.id, at("2030-06-02T10:00:00.000Z"));

    const second = await client(session()).recordReturn({
      id,
      lines: [{ reservationItemId: line, quantity: 2 }],
      notifyCustomer: false,
    });
    assert.deepEqual(
      second.lines.map((entry) => [entry.returned, entry.outstanding]),
      [[5, 0]],
    );
    await dateReturn(second.recorded[0]!.id, at("2030-06-02T14:00:00.000Z"));

    // Before the first return and its hour of buffer: all five out.
    assert.equal(
      await freeOver(chairs, {
        start: at("2030-06-02T10:30:00Z"),
        end: at("2030-06-02T10:45:00Z"),
      }),
      0,
    );
    // From 11:00 (10:00 plus the buffer): the three are free, the two still out.
    assert.equal(
      await freeOver(chairs, {
        start: at("2030-06-02T11:00:00Z"),
        end: at("2030-06-02T12:00:00Z"),
      }),
      3,
    );
    // The second return's buffer still holds its two until 15:00.
    assert.equal(
      await freeOver(chairs, {
        start: at("2030-06-02T14:30:00Z"),
        end: at("2030-06-02T15:30:00Z"),
      }),
      3,
    );
    // From 15:00, all five are free, long before the reservation's end.
    assert.equal(
      await freeOver(chairs, {
        start: at("2030-06-02T15:00:00Z"),
        end: at("2030-06-03T12:00:00Z"),
      }),
      5,
    );

    const sixth = await rejects(
      client(session()).recordReturn({ id, lines: [{ reservationItemId: line, quantity: 1 }] }),
      "RESERVATION_RETURN_EXCEEDS_RENTED",
    );
    assert.equal(sixth.data.details?.returnable, 0);
    const rows = await louezDb.db.select().from(louezDb.reservationItemReturns);
    assert.equal(rows.length, 2, "the refused return wrote nothing");
  });

  // --- 2. Mixed lines: units and bulk ----------------------------------------------------

  test("a line of five with three units assigned gives back its units one by one and the rest in bulk, never more than five", async () => {
    const bikes = await product({ quantity: 5, trackUnits: true });
    const units = [];
    for (const identifier of ["B1", "B2", "B3", "B4", "B5"])
      units.push(await unit(bikes, identifier));
    const [u1, u2, u3] = units as [string, string, string];
    const { id, items } = await book([{ productId: bikes, quantity: 5, unitIds: [u1, u2, u3] }]);
    const line = items[0]!;

    // The bulk part is what no assigned unit names: two.
    await rejects(
      client(session()).recordReturn({ id, lines: [{ reservationItemId: line, quantity: 3 }] }),
      "RESERVATION_RETURN_EXCEEDS_RENTED",
    );
    const first = await client(session()).recordReturn({
      id,
      lines: [{ reservationItemId: line, quantity: 2, unitIds: [u1, u2] }],
      notifyCustomer: false,
    });
    assert.equal(first.recorded[0]?.quantity, 4);
    assert.deepEqual(
      first.recorded[0]?.units.map((entry) => entry.productUnitId).sort(),
      [u1, u2].sort(),
    );

    await rejects(
      client(session()).recordReturn({ id, lines: [{ reservationItemId: line, unitIds: [u1] }] }),
      "RESERVATION_RETURN_INVALID",
    );
    await rejects(
      client(session()).recordReturn({ id, lines: [{ reservationItemId: line, quantity: 1 }] }),
      "RESERVATION_RETURN_EXCEEDS_RENTED",
    );
    await rejects(
      client(session()).recordReturn({
        id,
        lines: [{ reservationItemId: line, unitIds: [units[3]!] }],
      }),
      "RESERVATION_RETURN_INVALID",
    );

    const last = await client(session()).recordReturn({
      id,
      lines: [{ reservationItemId: line, unitIds: [u3] }],
      notifyCustomer: false,
    });
    assert.deepEqual(
      last.lines.map((entry) => [entry.quantity, entry.returned, entry.outstanding]),
      [[5, 5, 0]],
    );
    assert.ok(last.lines[0]!.units.every((entry) => entry.returned));
    await rejects(
      client(session()).recordReturn({ id, lines: [{ reservationItemId: line, quantity: 1 }] }),
      "RESERVATION_RETURN_EXCEEDS_RENTED",
    );

    // A unit back is busy no longer: another booking may hold it once it is back.
    const busy = await louezDb.findBusyUnitIds(louezDb.db, {
      unitIds: [u1, u3],
      start: at("2030-06-02T09:00:00Z"),
      end: at("2030-06-02T18:00:00Z"),
      blockingStatuses: ["pending", "confirmed", "ongoing"],
      turnoverBufferMinutes: 0,
    });
    assert.equal(busy.size, 0, "returned units hold nothing after their return");
    const events = await louezDb.db
      .select({ type: louezDb.productUnitEvents.type })
      .from(louezDb.productUnitEvents)
      .where(orm.eq(louezDb.productUnitEvents.productUnitId, u1));
    assert.deepEqual(
      events.map((event) => event.type),
      ["returned"],
    );
  });

  test("a unit back damaged goes into maintenance at once, and its return cannot be undone while it is there", async () => {
    const bikes = await product({ quantity: 2, trackUnits: true });
    const u1 = await unit(bikes, "B1");
    await unit(bikes, "B2");
    const { id, items } = await book([{ productId: bikes, quantity: 1, unitIds: [u1] }], {
      start: new Date(Date.now() - 86_400_000),
      end: new Date(Date.now() + 2 * 86_400_000),
    });
    const recorded = await client(session()).recordReturn({
      id,
      lines: [{ reservationItemId: items[0]!, unitIds: [u1] }],
      maintenanceUnitIds: [u1],
      maintenanceNote: "Bent wheel",
      notifyCustomer: false,
    });
    const downtimeId = recorded.recorded[0]?.units[0]?.downtimeId;
    assert.ok(downtimeId, "the unit went into maintenance");
    const [downtime] = await louezDb.db
      .select()
      .from(louezDb.productUnitDowntimes)
      .where(orm.eq(louezDb.productUnitDowntimes.id, downtimeId));
    assert.equal(downtime?.endsAt, null);
    assert.equal(downtime?.reason, "repair");
    assert.equal(downtime?.note, "Bent wheel");

    await rejects(
      client(session()).cancelReturn({ id, returnId: recorded.recorded[0]!.id }),
      "RESERVATION_UNITS_UNAVAILABLE",
    );
    await rejects(
      client(session()).cancelReturn({
        id,
        returnId: recorded.recorded[0]!.id,
        allowOverbooking: true,
      }),
      "RESERVATION_UNITS_UNAVAILABLE",
    );
  });

  test("only an ongoing reservation's returnable lines come back in part", async () => {
    const chairs = await product({ quantity: 5 });
    const cups = await product({ quantity: 50, stockKind: "consumable" });
    const confirmed = await book([{ productId: chairs, quantity: 2 }], { status: "confirmed" });
    await rejects(
      client(session()).recordReturn({
        id: confirmed.id,
        lines: [{ reservationItemId: confirmed.items[0]!, quantity: 1 }],
      }),
      "RESERVATION_NOT_ONGOING",
    );
    const ongoing = await book([{ productId: cups, quantity: 10 }]);
    await rejects(
      client(session()).recordReturn({
        id: ongoing.id,
        lines: [{ reservationItemId: ongoing.items[0]!, quantity: 1 }],
      }),
      "RESERVATION_ITEM_NOT_RETURNABLE",
    );
  });

  // --- 3. Undoing a return whose stock was booked since --------------------------------

  test("undoing a return whose stock was booked since is refused, and goes through when the store books over the stock", async () => {
    const chairs = await product({ quantity: 5 });
    const now = Date.now();
    const { id, items } = await book([{ productId: chairs, quantity: 5 }], {
      start: new Date(now - 86_400_000),
      end: new Date(now + 2 * 86_400_000),
    });
    const recorded = await client(session()).recordReturn({
      id,
      lines: [{ reservationItemId: items[0]!, quantity: 2 }],
      notifyCustomer: false,
    });
    // The two chairs freed are booked by another customer meanwhile.
    await book([{ productId: chairs, quantity: 2 }], {
      status: "confirmed",
      start: new Date(now + 3_600_000),
      end: new Date(now + 86_400_000),
    });
    const returnId = recorded.recorded[0]!.id;

    const refused = await rejects(
      client(session()).cancelReturn({ id, returnId }),
      "RESERVATION_INSUFFICIENT_CAPACITY",
    );
    const shortfalls = refused.data.details?.shortfalls as Array<{
      requested: number;
      available: number;
      reservationItemId: string;
    }>;
    assert.deepEqual(
      shortfalls.map((entry) => [entry.reservationItemId, entry.requested, entry.available]),
      [[items[0], 5, 3]],
    );
    const [stillStanding] = await louezDb.db
      .select({ cancelledAt: louezDb.reservationItemReturns.cancelledAt })
      .from(louezDb.reservationItemReturns)
      .where(orm.eq(louezDb.reservationItemReturns.id, returnId));
    assert.equal(stillStanding?.cancelledAt, null, "a refusal writes nothing");

    // An API key may not book over the stock on its own: a person approves it.
    const key = await agentKey();
    await rejects(
      client(key("undo-over-stock")).cancelReturn({ id, returnId, allowOverbooking: true }),
      "APPROVAL_REQUIRED",
    );

    const undone = await client(session()).cancelReturn({ id, returnId, allowOverbooking: true });
    assert.ok(undone.cancelled.cancelledAt);
    assert.equal(undone.cancelled.cancelledByUserId, OWNER);
    assert.deepEqual(undone.capacity, { overbooked: true, shortfalls });
    assert.deepEqual(
      undone.lines.map((entry) => [entry.returned, entry.outstanding]),
      [[0, 5]],
    );
    const [activity] = await louezDb.db
      .select({ metadata: louezDb.reservationActivity.metadata })
      .from(louezDb.reservationActivity)
      .where(orm.eq(louezDb.reservationActivity.activityType, "partial_return_cancelled"));
    assert.equal(activity?.metadata?.overbooked, true);
    assert.equal(activity?.metadata?.returnId, returnId);
    await rejects(
      client(session()).cancelReturn({ id, returnId }),
      "RESERVATION_RETURN_ALREADY_CANCELLED",
    );
  });

  test("undoing a return whose stock is still free needs no flag", async () => {
    const chairs = await product({ quantity: 5 });
    const now = Date.now();
    const { id, items } = await book([{ productId: chairs, quantity: 3 }], {
      start: new Date(now - 86_400_000),
      end: new Date(now + 86_400_000),
    });
    const recorded = await client(session()).recordReturn({
      id,
      lines: [{ reservationItemId: items[0]!, quantity: 3 }],
      notifyCustomer: false,
    });
    const undone = await client(session()).cancelReturn({ id, returnId: recorded.recorded[0]!.id });
    assert.deepEqual(undone.capacity, { overbooked: false, shortfalls: [] });
    assert.deepEqual(
      undone.returns.map((entry) => entry.cancelledAt !== null),
      [true],
      "the undone return stays listed",
    );
  });

  // --- 4. One receipt per action -------------------------------------------------------

  test("one action over three lines queues exactly one receipt; none when unchecked, turned off, on an undo or on the full return", async () => {
    const lines = [];
    for (let index = 0; index < 3; index += 1) {
      lines.push({ productId: await product({ quantity: 5 }), quantity: 2 });
    }
    const { id, items } = await book(lines);

    const action = await client(session()).recordReturn({
      id,
      lines: items.map((item) => ({ reservationItemId: item, quantity: 1 })),
      actionKey: "action-three-lines",
    });
    assert.equal(action.recorded.length, 3);
    assert.deepEqual(action.customerEmail, { status: "queued", to: "ada@pr.test" });
    let emails = await partialEmails();
    assert.equal(emails.length, 1, "one e-mail for the whole action");
    assert.deepEqual(dispatched, [emails[0]!.id]);
    const payload = emails[0]!.payload as {
      to: string;
      actionKey: string;
      returned: Array<{ name: string; quantity: number }>;
      stillOut: Array<{ name: string; quantity: number }>;
      depositHeld: boolean;
      locale: string;
    };
    assert.equal(payload.to, "ada@pr.test");
    assert.equal(payload.actionKey, "action-three-lines");
    assert.deepEqual(
      payload.returned.map((entry) => entry.quantity),
      [1, 1, 1],
    );
    assert.deepEqual(
      payload.stillOut.map((entry) => entry.quantity),
      [1, 1, 1],
    );
    assert.equal(payload.depositHeld, true);
    assert.equal(payload.locale, "fr");

    // The same action again, a double click: nothing more written or sent.
    const replay = await client(session()).recordReturn({
      id,
      lines: items.map((item) => ({ reservationItemId: item, quantity: 1 })),
      actionKey: "action-three-lines",
    });
    assert.equal(replay.replayed, true);
    assert.equal(replay.customerEmail.status, "queued");
    assert.equal((await louezDb.db.select().from(louezDb.reservationItemReturns)).length, 3);
    assert.equal((await partialEmails()).length, 1);
    await rejects(
      client(session()).recordReturn({
        id,
        lines: [{ reservationItemId: items[0]!, quantity: 1 }],
        actionKey: "action-three-lines",
      }),
      "RESERVATION_RETURN_ACTION_REUSED",
    );

    // Unchecked for this action.
    const unchecked = await client(session()).recordReturn({
      id,
      lines: [{ reservationItemId: items[0]!, quantity: 1 }],
      notifyCustomer: false,
    });
    assert.deepEqual(unchecked.customerEmail, { status: "not_requested", to: null });

    // Turned off by the store.
    await setStore(
      {},
      { customer_partial_return: { enabled: false, email: true, sms: false }, templates: {} },
    );
    const turnedOff = await client(session()).recordReturn({
      id,
      lines: [{ reservationItemId: items[1]!, quantity: 1 }],
    });
    assert.deepEqual(turnedOff.customerEmail, { status: "turned_off", to: null });
    emails = await partialEmails();
    assert.equal(emails.length, 1);

    // An undo is a correction: no message.
    await client(session()).cancelReturn({ id, returnId: turnedOff.recorded[0]!.id });
    assert.equal((await partialEmails()).length, 1);

    // The full return closes the reservation as before, and sends no receipt.
    await client(session()).updateStatus({ id, status: "completed" });
    assert.equal((await partialEmails()).length, 1);
  });

  test("a customer without an e-mail address gets no receipt", async () => {
    await louezDb.db
      .update(louezDb.customers)
      .set({ email: "" })
      .where(orm.eq(louezDb.customers.id, CUSTOMER));
    try {
      const chairs = await product({ quantity: 5 });
      const { id, items } = await book([{ productId: chairs, quantity: 2 }]);
      const recorded = await client(session()).recordReturn({
        id,
        lines: [{ reservationItemId: items[0]!, quantity: 1 }],
      });
      assert.equal(recorded.customerEmail.status, "no_email");
      assert.equal((await partialEmails()).length, 0);
    } finally {
      await louezDb.db
        .update(louezDb.customers)
        .set({ email: "ada@pr.test" })
        .where(orm.eq(louezDb.customers.id, CUSTOMER));
    }
  });

  // --- 5. Price, deposit and the full return ---------------------------------------------

  test("a partial return changes no price and releases no deposit; the full return closes the reservation and keeps the earlier returns' dates", async () => {
    const chairs = await product({ quantity: 5 });
    const { id, items } = await book([{ productId: chairs, quantity: 5 }]);
    const read = () =>
      louezDb.db
        .select({
          status: louezDb.reservations.status,
          subtotalAmount: louezDb.reservations.subtotalAmount,
          totalAmount: louezDb.reservations.totalAmount,
          depositAmount: louezDb.reservations.depositAmount,
          depositStatus: louezDb.reservations.depositStatus,
          returnedAt: louezDb.reservations.returnedAt,
        })
        .from(louezDb.reservations)
        .where(orm.eq(louezDb.reservations.id, id));
    const [before] = await read();

    const recorded = await client(session()).recordReturn({
      id,
      lines: [{ reservationItemId: items[0]!, quantity: 3 }],
      notifyCustomer: false,
    });
    const [afterPartial] = await read();
    assert.deepEqual(afterPartial, before, "the reservation's row is as it was");
    assert.equal((await louezDb.db.select().from(louezDb.payments)).length, 0, "no money moved");
    const [item] = await louezDb.db
      .select({
        totalPrice: louezDb.reservationItems.totalPrice,
        quantity: louezDb.reservationItems.quantity,
      })
      .from(louezDb.reservationItems)
      .where(orm.eq(louezDb.reservationItems.id, items[0]!));
    assert.deepEqual(item, { totalPrice: "50.00", quantity: 5 });

    await client(session()).updateStatus({ id, status: "completed" });
    const [completed] = await read();
    assert.equal(completed?.status, "completed");
    assert.ok(completed?.returnedAt, "the full return is dated");
    assert.equal(completed?.depositStatus, "authorized", "the deposit is the store's to settle");
    const [kept] = await louezDb.db
      .select({ returnedAt: louezDb.reservationItemReturns.returnedAt })
      .from(louezDb.reservationItemReturns)
      .where(orm.eq(louezDb.reservationItemReturns.id, recorded.recorded[0]!.id));
    assert.equal(kept?.returnedAt.getTime(), recorded.recorded[0]!.returnedAt.getTime());
    await rejects(
      client(session()).recordReturn({
        id,
        lines: [{ reservationItemId: items[0]!, quantity: 1 }],
      }),
      "RESERVATION_NOT_ONGOING",
    );
  });

  // --- Dates moved with part of the items back ------------------------------------------------

  test("new dates check only what is still out", async () => {
    const chairs = await product({ quantity: 5 });
    const now = Date.now();
    const start = new Date(Math.floor((now - 86_400_000) / 1000) * 1000);
    const end = new Date(Math.floor((now + 86_400_000) / 1000) * 1000);
    const { id, items } = await book([{ productId: chairs, quantity: 5 }], { start, end });
    await client(session()).recordReturn({
      id,
      lines: [{ reservationItemId: items[0]!, quantity: 3 }],
      notifyCustomer: false,
    });
    // Three chairs booked by another customer right after the current end.
    await book([{ productId: chairs, quantity: 3 }], {
      status: "confirmed",
      start: new Date(end.getTime() + 3_600_000),
      end: new Date(end.getTime() + 2 * 86_400_000),
    });
    // Extending to past their start: the two still out fit next to them.
    const verdict = await louezDb.runReservationChange(
      { reservationId: id, storeId: STORE },
      (tx) =>
        inventory.checkDateChangeInventory(
          tx,
          id,
          STORE,
          { start, end: new Date(end.getTime() + 86_400_000) },
          { refuses: true, allowOverbooking: false, overrideTurnoverBuffer: false },
        ),
    );
    assert.deepEqual(verdict.bookedOver, []);
  });

  // --- Fixes: stock checks of an undo, late returns, maintenance, receipts --------------------

  test("undoing a return is refused when a sibling line of the same product would go short", async () => {
    const chairs = await product({ quantity: 2 });
    const now = Date.now();
    const { id, items } = await book(
      [
        { productId: chairs, quantity: 1 },
        { productId: chairs, quantity: 1 },
      ],
      { start: new Date(now - 86_400_000), end: new Date(now + 2 * 86_400_000) },
    );
    const recorded = await client(session()).recordReturn({
      id,
      lines: [{ reservationItemId: items[0]!, quantity: 1 }],
      notifyCustomer: false,
    });
    // The chair freed is booked by another customer meanwhile.
    await book([{ productId: chairs, quantity: 1 }], {
      status: "confirmed",
      start: new Date(now + 3_600_000),
      end: new Date(now + 86_400_000),
    });
    const returnId = recorded.recorded[0]!.id;
    await rejects(
      client(session()).cancelReturn({ id, returnId }),
      "RESERVATION_INSUFFICIENT_CAPACITY",
    );
    const undone = await client(session()).cancelReturn({ id, returnId, allowOverbooking: true });
    assert.equal(undone.capacity.overbooked, true);
  });

  test("undoing a return checks the stock to the end a live extension checkout holds", async () => {
    const chairs = await product({ quantity: 5 });
    const now = Date.now();
    const end = new Date(now + 86_400_000);
    const { id, items } = await book([{ productId: chairs, quantity: 5 }], {
      start: new Date(now - 86_400_000),
      end,
    });
    // The customer is paying for two more days.
    await louezDb.db.insert(louezDb.reservationActivity).values({
      id: nextId("pr_act"),
      reservationId: id,
      activityType: "modified",
      metadata: {
        kind: "rental_extension",
        status: "checkout",
        expiresMs: now + 3_600_000,
        requestedEndMs: end.getTime() + 2 * 86_400_000,
      },
    });
    const recorded = await client(session()).recordReturn({
      id,
      lines: [{ reservationItemId: items[0]!, quantity: 2 }],
      notifyCustomer: false,
    });
    // Two chairs booked after the stored end, inside the extension.
    await book([{ productId: chairs, quantity: 2 }], {
      status: "confirmed",
      start: new Date(end.getTime() + 3_600_000),
      end: new Date(end.getTime() + 86_400_000),
    });
    await rejects(
      client(session()).cancelReturn({ id, returnId: recorded.recorded[0]!.id }),
      "RESERVATION_INSUFFICIENT_CAPACITY",
    );
  });

  test("a late return holds what came back until it did, then for the buffer: quantities and units", async () => {
    await setStore({ turnoverBufferMinutes: 30 }, null);
    const chairs = await product({ quantity: 2 });
    const bikes = await product({ quantity: 1, trackUnits: true });
    const bike = await unit(bikes, "B1");
    const due = at("2030-06-03T10:00:00Z");
    const { id, items } = await book(
      [
        { productId: chairs, quantity: 2 },
        { productId: bikes, quantity: 1, unitIds: [bike] },
      ],
      { end: due },
    );
    const recorded = await client(session()).recordReturn({
      id,
      lines: [
        { reservationItemId: items[0]!, quantity: 2 },
        { reservationItemId: items[1]!, unitIds: [bike] },
      ],
      notifyCustomer: false,
    });
    // Due back at 10:00, back at 11:00.
    for (const entry of recorded.recorded) await dateReturn(entry.id, at("2030-06-03T11:00:00Z"));

    assert.equal(
      await freeOver(
        chairs,
        { start: at("2030-06-03T11:15:00Z"), end: at("2030-06-03T12:00:00Z") },
        2,
      ),
      0,
    );
    assert.equal(
      await freeOver(
        chairs,
        { start: at("2030-06-03T11:30:00Z"), end: at("2030-06-03T12:00:00Z") },
        2,
      ),
      2,
    );
    const busy = (start: string, end: string) =>
      louezDb.findBusyUnitIds(louezDb.db, {
        unitIds: [bike],
        start: at(start),
        end: at(end),
        blockingStatuses: ["pending", "confirmed", "ongoing"],
        turnoverBufferMinutes: 30,
      });
    assert.equal((await busy("2030-06-03T11:15:00Z", "2030-06-03T12:00:00Z")).get(bike), "buffer");
    assert.equal((await busy("2030-06-03T11:30:00Z", "2030-06-03T12:00:00Z")).size, 0);
  });

  test("an overdue rental's undone return still checks its units: one in maintenance stays in", async () => {
    const bikes = await product({ quantity: 2, trackUnits: true });
    const damaged = await unit(bikes, "B1");
    const sound = await unit(bikes, "B2");
    const now = Date.now();
    // Due back an hour ago, still out.
    const { id, items } = await book(
      [{ productId: bikes, quantity: 2, unitIds: [damaged, sound] }],
      { start: new Date(now - 2 * 86_400_000), end: new Date(now - 3_600_000) },
    );
    const intoMaintenance = await client(session()).recordReturn({
      id,
      lines: [{ reservationItemId: items[0]!, unitIds: [damaged] }],
      maintenanceUnitIds: [damaged],
      notifyCustomer: false,
    });
    await rejects(
      client(session()).cancelReturn({ id, returnId: intoMaintenance.recorded[0]!.id }),
      "RESERVATION_UNITS_UNAVAILABLE",
    );
    await rejects(
      client(session()).cancelReturn({
        id,
        returnId: intoMaintenance.recorded[0]!.id,
        allowOverbooking: true,
      }),
      "RESERVATION_UNITS_UNAVAILABLE",
    );

    // A unit free now goes back out, past the end as before.
    const back = await client(session()).recordReturn({
      id,
      lines: [{ reservationItemId: items[0]!, unitIds: [sound] }],
      notifyCustomer: false,
    });
    const undone = await client(session()).cancelReturn({ id, returnId: back.recorded[0]!.id });
    assert.ok(undone.cancelled.cancelledAt);
  });

  test("a unit goes into maintenance from a return only by the right to declare a downtime", async () => {
    const bikes = await product({ quantity: 1, trackUnits: true });
    const bike = await unit(bikes, "B1");
    const { id, items } = await book([{ productId: bikes, quantity: 1, unitIds: [bike] }]);
    const input = {
      id,
      lines: [{ reservationItemId: items[0]!, unitIds: [bike] }],
      maintenanceUnitIds: [bike],
      notifyCustomer: false,
    };
    const readOnlyProducts = await agentKey("read");
    await rejects(
      client(readOnlyProducts("maintenance-1")).recordReturn(input),
      "PERMISSION_DENIED",
    );
    assert.equal((await louezDb.db.select().from(louezDb.reservationItemReturns)).length, 0);
    assert.equal((await louezDb.db.select().from(louezDb.productUnitDowntimes)).length, 0);

    const writer = await agentKey("write");
    const recorded = await client(writer("maintenance-2")).recordReturn(input);
    assert.ok(recorded.recorded[0]?.units[0]?.downtimeId);
  });

  test("a unit put into maintenance names the other bookings that hold it from then", async () => {
    const bikes = await product({ quantity: 1, trackUnits: true });
    const bike = await unit(bikes, "B1");
    const now = Date.now();
    const { id, items } = await book([{ productId: bikes, quantity: 1, unitIds: [bike] }], {
      start: new Date(now - 86_400_000),
      end: new Date(now + 3_600_000),
    });
    // The same bike is promised to a booking tomorrow.
    const next = await book([{ productId: bikes, quantity: 1, unitIds: [bike] }], {
      status: "confirmed",
      start: new Date(now + 86_400_000),
      end: new Date(now + 2 * 86_400_000),
    });
    const recorded = await client(session()).recordReturn({
      id,
      lines: [{ reservationItemId: items[0]!, unitIds: [bike] }],
      maintenanceUnitIds: [bike],
      notifyCustomer: false,
    });
    assert.deepEqual(
      recorded.maintenanceConflicts.map((conflict) => [conflict.unitId, conflict.reservationId]),
      [[bike, next.id]],
    );
    const [activity] = await louezDb.db
      .select({ metadata: louezDb.reservationActivity.metadata })
      .from(louezDb.reservationActivity)
      .where(orm.eq(louezDb.reservationActivity.activityType, "partial_return"));
    const maintenance = activity?.metadata?.maintenance as {
      conflicts: Array<{ reservationId: string }>;
    };
    assert.deepEqual(
      maintenance.conflicts.map((conflict) => conflict.reservationId),
      [next.id],
    );
  });

  test("a test reservation's return puts no real unit into maintenance", async () => {
    const bikes = await product({ quantity: 1, trackUnits: true });
    const bike = await unit(bikes, "B1");
    const { id, items } = await book([{ productId: bikes, quantity: 1, unitIds: [bike] }]);
    await louezDb.db
      .update(louezDb.reservations)
      .set({ isTest: true })
      .where(orm.eq(louezDb.reservations.id, id));
    const refused = await rejects(
      client(session()).recordReturn({
        id,
        lines: [{ reservationItemId: items[0]!, unitIds: [bike] }],
        maintenanceUnitIds: [bike],
        notifyCustomer: false,
      }),
      "RESERVATION_RETURN_INVALID",
    );
    assert.equal(refused.data.details?.reason, "maintenance_on_test_reservation");
    assert.equal((await louezDb.db.select().from(louezDb.productUnitDowntimes)).length, 0);
    // The return itself is recorded.
    await client(session()).recordReturn({
      id,
      lines: [{ reservationItemId: items[0]!, unitIds: [bike] }],
      notifyCustomer: false,
    });
  });

  test("the receipt lists still out the returnable lines only", async () => {
    const chairs = await product({ quantity: 5 });
    const cups = await product({ quantity: 50, stockKind: "consumable" });
    const { id, items } = await book([
      { productId: chairs, quantity: 3 },
      { productId: cups, quantity: 10 },
    ]);
    await client(session()).recordReturn({
      id,
      lines: [{ reservationItemId: items[0]!, quantity: 1 }],
    });
    const [email] = await partialEmails();
    const payload = email?.payload as { stillOut: Array<{ reservationItemId: string }> };
    assert.deepEqual(
      payload.stillOut.map((line) => line.reservationItemId),
      [items[0]],
    );
  });

  test("once the reservation is returned whole, nothing is still out", async () => {
    const chairs = await product({ quantity: 5 });
    const { id, items } = await book([{ productId: chairs, quantity: 4 }]);
    await client(session()).recordReturn({
      id,
      lines: [{ reservationItemId: items[0]!, quantity: 1 }],
      notifyCustomer: false,
    });
    await client(session()).updateStatus({ id, status: "completed" });
    const listed = await client(session()).listReturns({ id });
    assert.deepEqual(
      listed.lines.map((line) => [line.quantity, line.returned, line.outstanding]),
      [[4, 1, 0]],
    );
  });

  // --- Reads ----------------------------------------------------------------------------------

  test("the reservation and its returns read the same lines and returns", async () => {
    const chairs = await product({ quantity: 5 });
    const { id, items } = await book([{ productId: chairs, quantity: 4 }]);
    const recorded = await client(session()).recordReturn({
      id,
      lines: [{ reservationItemId: items[0]!, quantity: 1 }],
      notifyCustomer: false,
    });
    const listed = await client(session()).listReturns({ id });
    assert.deepEqual(listed.returns, recorded.returns);
    assert.deepEqual(listed.lines, recorded.lines);
    const reservation = await client(session()).get({ id });
    assert.deepEqual(reservation.items[0]?.returns, recorded.returns);
    assert.ok(events.some((event) => event.type === "reservation.returnsChanged"));
    const [activity] = await louezDb.db
      .select({
        metadata: louezDb.reservationActivity.metadata,
        userId: louezDb.reservationActivity.userId,
      })
      .from(louezDb.reservationActivity)
      .where(orm.eq(louezDb.reservationActivity.activityType, "partial_return"));
    assert.equal(activity?.userId, OWNER);
    assert.equal(activity?.metadata?.customerEmail, "not_requested");
  });
});

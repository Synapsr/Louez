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

process.env.AUTH_SECRET ??= "preparation-test-secret";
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
          return id ? { user: { id, email: `${id}@rp.test` } } : null;
        },
      },
    },
  },
});

// The "Prepared" flag of a reservation, on the database: the store's
// setting, the mark and its history, what clears it, and the inspection a
// store requires before pickup and return.

const OWNER = "rp_owner_user_000001";
const STORE = "rp_store_a_000000001";
const OTHER_STORE = "rp_store_b_000000001";
const CUSTOMER = "rp_customer_00000001";
const OTHER_CUSTOMER = "rp_customer_00000002";

const START = new Date("2030-06-01T09:00:00Z");
const END = new Date("2030-06-03T09:00:00Z");

describe("reservation preparation (database)", { skip: skipWithoutTestDatabase() }, () => {
  let database: TestDatabase;
  let louezDb: typeof import("@louez/db");
  let orpc: typeof import("@orpc/server");
  let orm: typeof import("drizzle-orm");
  let apiKeys: typeof import("../../services/api-keys");
  let preparation: typeof import("../../services/reservation-preparation");
  let customerFields: typeof import("../../services/customer-fields");
  let customerFieldsOnline: typeof import("../../services/customer-fields-online");
  let profileFields: typeof import("../../services/customer-profile-fields");
  let reservationsRouter: typeof import("./reservations").dashboardReservationsRouter;
  let settingsRouter: typeof import("./settings").dashboardSettingsRouter;

  const events: ApiEvent[] = [];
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
    dispatchEffects: () => {},
    emailConfigured: () => true,
    smsConfigured: () => true,
  };

  const settings = {
    reservationMode: "request" as const,
    currency: "EUR",
    pendingBlocksAvailability: false,
    advanceNoticeMinutes: 0,
    minRentalMinutes: 0,
    turnoverBufferMinutes: 0,
    contractSignatureMode: "optional" as const,
  };
  const preparing = { ...settings, reservationPreparationEnabled: true };

  before(async () => {
    database = await createTestDatabase("api_preparation");
    louezDb = await import("@louez/db");
    orpc = await import("@orpc/server");
    orm = await import("drizzle-orm");
    apiKeys = await import("../../services/api-keys");
    preparation = await import("../../services/reservation-preparation");
    customerFields = await import("../../services/customer-fields");
    customerFieldsOnline = await import("../../services/customer-fields-online");
    profileFields = await import("../../services/customer-profile-fields");
    ({ dashboardReservationsRouter: reservationsRouter } = await import("./reservations"));
    ({ dashboardSettingsRouter: settingsRouter } = await import("./settings"));

    await louezDb.db
      .insert(louezDb.users)
      .values({ id: OWNER, email: "owner@rp.test", name: "Olive Owner" });
    await louezDb.db.insert(louezDb.stores).values([
      { id: STORE, userId: OWNER, name: "A store", slug: "rp-store-a", settings },
      { id: OTHER_STORE, userId: OWNER, name: "B store", slug: "rp-store-b", settings: preparing },
    ]);
    await louezDb.db.insert(louezDb.storeMembers).values([
      { storeId: STORE, userId: OWNER, role: "owner" },
      { storeId: OTHER_STORE, userId: OWNER, role: "owner" },
    ]);
    await louezDb.db.insert(louezDb.customers).values([
      { id: CUSTOMER, storeId: STORE, email: "ada@rp.test", firstName: "Ada", lastName: "L" },
      {
        id: OTHER_CUSTOMER,
        storeId: OTHER_STORE,
        email: "grace@rp.test",
        firstName: "Grace",
        lastName: "H",
      },
    ]);
  });

  after(async () => {
    await louezDb?.db.$client.end();
    await database?.drop();
  });

  beforeEach(async () => {
    events.length = 0;
    await louezDb.db.delete(louezDb.apiEffects);
    await louezDb.db.delete(louezDb.apiOperations);
    await louezDb.db.delete(louezDb.inspections);
    await louezDb.db.delete(louezDb.customerFieldValues);
    await louezDb.db.delete(louezDb.customerFieldTargets);
    await louezDb.db.delete(louezDb.customerFieldDefinitions);
    await louezDb.db.delete(louezDb.reservationItemDetails);
    await louezDb.db.delete(louezDb.reservationItemUnits);
    await louezDb.db.delete(louezDb.reservationActivity);
    await louezDb.db.delete(louezDb.reservationItems);
    await louezDb.db.delete(louezDb.reservations);
    await louezDb.db.delete(louezDb.productUnits);
    await louezDb.db.delete(louezDb.products);
    await setSettings(preparing);
  });

  // --- Callers --------------------------------------------------------------

  const setSettings = (value: import("@louez/types").StoreSettings) =>
    louezDb.db
      .update(louezDb.stores)
      .set({ settings: value })
      .where(orm.eq(louezDb.stores.id, STORE));

  function session(store = STORE): BaseContext {
    return {
      headers: new Headers({
        [SESSION_HEADER]: OWNER,
        cookie: `louez_active_store=${store}`,
      }),
      transport: "rpc",
      ports,
      receipt: {},
    };
  }

  type Permissions = Parameters<typeof apiKeys.createApiKey>[0]["permissions"];
  async function apiKey(reservations: "read" | "write" = "write"): Promise<BaseContext> {
    const created = await apiKeys.createApiKey({
      db: louezDb.db,
      storeId: STORE,
      userId: OWNER,
      name: "Preparation agent",
      permissions: {
        reservations,
        products: "read",
        customers: "read",
        categories: "read",
        payments: "read",
        analytics: "read",
        settings: "write",
      } satisfies Permissions,
    });
    return {
      headers: new Headers({ authorization: `Bearer ${created.key}` }),
      transport: "openapi",
      ports,
      receipt: {},
    };
  }

  type Reservations = RouterClient<typeof reservationsRouter>;
  const reservationsClient = (context: BaseContext) =>
    orpc.createRouterClient(reservationsRouter, {
      context,
      path: ["dashboard", "reservations"],
    }) as Reservations;
  type Settings = RouterClient<typeof settingsRouter>;
  const settingsClient = (context: BaseContext) =>
    orpc.createRouterClient(settingsRouter, {
      context,
      path: ["dashboard", "settings"],
    }) as Settings;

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
  const nextId = (prefix: string) => `${prefix}_${String(++counter).padStart(12, "0")}`;

  async function product(store = STORE) {
    const id = nextId("rp_prd");
    await louezDb.db.insert(louezDb.products).values({
      id,
      storeId: store,
      name: `Kayak ${id}`,
      price: "10.00",
      pricingMode: "day",
      quantity: 5,
    });
    return id;
  }

  async function reservation(
    status: "pending" | "confirmed" | "ongoing" | "completed",
    options: {
      store?: string;
      productId?: string;
      start?: Date;
      end?: Date;
      /** A line typed by hand, of no product. */
      customLine?: boolean;
    } = {},
  ) {
    const id = nextId("rp_res");
    const store = options.store ?? STORE;
    // A fixture, so it may start in any status.
    await louezDb.db.insert(louezDb.reservations).values({
      id,
      storeId: store,
      customerId: store === STORE ? CUSTOMER : OTHER_CUSTOMER,
      number: id,
      status,
      startDate: options.start ?? START,
      endDate: options.end ?? END,
      subtotalAmount: "20.00",
      depositAmount: "0.00",
      totalAmount: "20.00",
      source: "manual",
    });
    const itemId = nextId("rp_itm");
    await louezDb.db.insert(louezDb.reservationItems).values({
      id: itemId,
      reservationId: id,
      productId: options.customLine ? null : (options.productId ?? (await product(store))),
      isCustomItem: options.customLine ?? false,
      quantity: 1,
      unitPrice: "10.00",
      depositPerUnit: "0.00",
      totalPrice: "20.00",
      productSnapshot: { name: "Kayak", description: null, images: [] },
    });
    return { id, itemId };
  }

  async function rowOf(id: string) {
    const [row] = await louezDb.db
      .select({
        status: louezDb.reservations.status,
        startDate: louezDb.reservations.startDate,
        endDate: louezDb.reservations.endDate,
        preparedAt: louezDb.reservations.preparedAt,
        preparedBy: louezDb.reservations.preparedBy,
        detailsRevision: louezDb.reservations.detailsRevision,
      })
      .from(louezDb.reservations)
      .where(orm.eq(louezDb.reservations.id, id));
    assert.ok(row, id);
    return row;
  }

  async function historyOf(id: string) {
    const rows = await louezDb.db
      .select({
        type: louezDb.reservationActivity.activityType,
        userId: louezDb.reservationActivity.userId,
        metadata: louezDb.reservationActivity.metadata,
      })
      .from(louezDb.reservationActivity)
      .where(orm.eq(louezDb.reservationActivity.reservationId, id));
    return rows.filter((row) => row.type === "prepared" || row.type === "preparation_cleared");
  }

  /** Marked by hand, as a mark committed earlier leaves the row. */
  const markDirectly = (id: string) =>
    louezDb.db
      .update(louezDb.reservations)
      .set({ preparedAt: new Date("2030-05-31T08:00:00Z"), preparedBy: OWNER })
      .where(orm.eq(louezDb.reservations.id, id));

  // --- The store's setting --------------------------------------------------

  test("off by default: read and turned on with the reservation rules; turned off, the marks stay", async () => {
    await setSettings(settings);
    const { id } = await reservation("confirmed");
    const key = await apiKey();

    const rules = (await settingsClient(session()).get({})).reservationRules;
    assert.equal(rules.reservationPreparationEnabled, false);
    for (const context of [session(), key]) {
      await rejects(
        reservationsClient(context).setPrepared({ id, prepared: true }),
        "RESERVATION_PREPARATION_DISABLED",
      );
    }
    assert.equal((await rowOf(id)).preparedAt, null);

    const on = await settingsClient(key).updateReservationRules({
      reservationPreparationEnabled: true,
    });
    assert.equal(on.reservationRules.reservationPreparationEnabled, true);
    await reservationsClient(session()).setPrepared({ id, prepared: true });

    const off = await settingsClient(session()).updateReservationRules({
      reservationPreparationEnabled: false,
    });
    assert.equal(off.reservationRules.reservationPreparationEnabled, false);
    const kept = await reservationsClient(session()).get({ id });
    assert.notEqual(kept.preparedAt, null, "turned off, what was recorded stays");
    assert.equal(kept.preparedBy?.id, OWNER);
    await rejects(
      reservationsClient(session()).setPrepared({ id, prepared: false }),
      "RESERVATION_PREPARATION_DISABLED",
    );
    assert.equal((await historyOf(id)).length, 1, "nothing more is written while it is off");
  });

  // --- The mark -------------------------------------------------------------

  test("the team marks and unmarks a confirmed reservation; the history records each, a repeat writes nothing", async () => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(12, 0, 0, 0);
    const { id } = await reservation("confirmed", {
      start: tomorrow,
      end: new Date(tomorrow.getTime() + 86_400_000),
    });
    const client = reservationsClient(session());
    const read = await client.get({ id });
    assert.equal(read.preparedAt, null);
    assert.equal(read.preparedBy, null);

    const marked = await client.setPrepared({
      id,
      prepared: true,
      preparationToken: read.preparationToken,
    });
    assert.equal(marked.prepared, true);
    assert.equal(marked.changed, true);
    assert.deepEqual(marked.preparedBy, { id: OWNER, name: "Olive Owner" });
    assert.ok(marked.links.dashboard.includes(`/dashboard/reservations/${id}`));
    const row = await rowOf(id);
    assert.equal(row.preparedAt?.getTime(), marked.preparedAt?.getTime(), "to the stored second");
    assert.equal(row.preparedBy, OWNER);
    assert.deepEqual(
      events.map((event) => event.type),
      ["reservation.preparationChanged"],
    );

    // What the dashboard, the API and agents read back.
    const detail = await client.get({ id });
    assert.equal(detail.preparedAt?.getTime(), row.preparedAt?.getTime());
    assert.deepEqual(detail.preparedBy, { id: OWNER, name: "Olive Owner" });
    const listed = (await client.list({})).items.find((item) => item.id === id);
    assert.equal(listed?.preparedAt?.getTime(), row.preparedAt?.getTime());
    const upcoming = await client.listUpcoming({ days: 3 });
    assert.equal(
      upcoming.pickups.find((entry) => entry.id === id)?.preparedAt?.getTime(),
      row.preparedAt?.getTime(),
    );

    const again = await client.setPrepared({ id, prepared: true });
    assert.equal(again.changed, false);
    assert.equal(again.preparedAt?.getTime(), row.preparedAt?.getTime());
    assert.equal((await historyOf(id)).length, 1, "a repeat writes nothing");

    const unmarked = await client.setPrepared({ id, prepared: false });
    assert.equal(unmarked.prepared, false);
    assert.equal(unmarked.preparedAt, null);
    assert.equal(unmarked.preparedBy, null);
    assert.equal((await rowOf(id)).preparedBy, null);
    const history = await historyOf(id);
    assert.deepEqual(
      history
        .map((entry) => [entry.type, entry.userId, entry.metadata])
        .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
      [
        ["preparation_cleared", OWNER, { actor: "store_user", reason: "unmarked" }],
        ["prepared", OWNER, { actor: "store_user" }],
      ],
    );
  });

  test("only a confirmed reservation is marked; another store's is not found; a read-only key is refused", async () => {
    const ongoing = await reservation("ongoing");
    await markDirectly(ongoing.id);
    for (const status of ["pending", "ongoing", "completed"] as const) {
      const { id } = status === "ongoing" ? ongoing : await reservation(status);
      const refusal = await rejects(
        reservationsClient(session()).setPrepared({ id, prepared: status !== "ongoing" }),
        "RESERVATION_NOT_PREPARABLE",
      );
      assert.deepEqual(refusal.data.details?.preparable, ["confirmed"]);
    }
    assert.notEqual(
      (await rowOf(ongoing.id)).preparedAt,
      null,
      "picked up: the mark stays as history",
    );

    const theirs = await reservation("confirmed", { store: OTHER_STORE });
    for (const context of [session(), await apiKey()]) {
      await rejects(
        reservationsClient(context).setPrepared({ id: theirs.id, prepared: true }),
        "RESERVATION_NOT_FOUND",
      );
    }
    assert.equal((await rowOf(theirs.id)).preparedAt, null);

    const { id } = await reservation("confirmed");
    await rejects(
      reservationsClient(await apiKey("read")).setPrepared({ id, prepared: true }),
      "PERMISSION_DENIED",
    );
    assert.equal((await rowOf(id)).preparedAt, null);
  });

  // --- A stale mark ---------------------------------------------------------

  test("a mark with a token read before its lines, units or dates changed is refused; a fresh one marks it", async () => {
    const { id, itemId } = await reservation("confirmed");
    const client = reservationsClient(session());
    const changes = [
      () =>
        louezDb.db
          .update(louezDb.reservationItems)
          .set({ quantity: 2 })
          .where(orm.eq(louezDb.reservationItems.id, itemId)),
      async () => {
        const [line] = await louezDb.db
          .select({ productId: louezDb.reservationItems.productId })
          .from(louezDb.reservationItems)
          .where(orm.eq(louezDb.reservationItems.id, itemId));
        const unitId = nextId("rp_unt");
        await louezDb.db
          .insert(louezDb.productUnits)
          .values({ id: unitId, productId: line?.productId ?? "", identifier: "K-1" });
        await louezDb.db.insert(louezDb.reservationItemUnits).values({
          id: nextId("rp_asg"),
          reservationItemId: itemId,
          productUnitId: unitId,
          identifierSnapshot: "K-1",
        });
      },
      () =>
        louezDb.db
          .update(louezDb.reservations)
          .set({ endDate: new Date("2030-06-04T09:00:00Z") })
          .where(orm.eq(louezDb.reservations.id, id)),
    ];
    for (const change of changes) {
      const { preparationToken } = await client.get({ id });
      await change();
      await rejects(
        client.setPrepared({ id, prepared: true, preparationToken }),
        "RESERVATION_PREPARATION_CHANGED",
      );
      assert.equal((await rowOf(id)).preparedAt, null);
    }
    const { preparationToken } = await client.get({ id });
    assert.equal(
      (await client.setPrepared({ id, prepared: true, preparationToken })).changed,
      true,
    );
  });

  test("a stale token is refused even once a colleague marked the reservation with a fresh one", async () => {
    const { id } = await reservation("confirmed");
    const required = await definition("customer", { isRequired: true });
    const definitions = await customerFields.listCustomerFieldDefinitions(STORE, {
      scope: "customer",
    });
    const client = reservationsClient(session());
    const stale = (await client.get({ id })).preparationToken;
    await louezDb.db.transaction((tx) =>
      customerFields.saveCustomerFieldValues(tx, {
        storeId: STORE,
        customerId: CUSTOMER,
        values: { [required]: "CD-2" },
        definitions,
      }),
    );
    const fresh = (await client.get({ id })).preparationToken;
    assert.equal(
      (await client.setPrepared({ id, prepared: true, preparationToken: fresh })).changed,
      true,
    );

    await rejects(
      client.setPrepared({ id, prepared: true, preparationToken: stale }),
      "RESERVATION_PREPARATION_CHANGED",
    );
    assert.equal(
      (await client.setPrepared({ id, prepared: true, preparationToken: fresh })).changed,
      false,
      "the fresh token finds it marked",
    );
  });

  test("a token read before the reservation was confirmed never marks it", async () => {
    const { id } = await reservation("pending");
    const client = reservationsClient(session());
    const { preparationToken } = await client.get({ id });
    await louezDb.db
      .update(louezDb.reservations)
      .set({ status: "confirmed" })
      .where(orm.eq(louezDb.reservations.id, id));
    await rejects(
      client.setPrepared({ id, prepared: true, preparationToken }),
      "RESERVATION_PREPARATION_CHANGED",
    );
    const confirmed = await client.get({ id });
    assert.equal(
      (
        await client.setPrepared({
          id,
          prepared: true,
          preparationToken: confirmed.preparationToken,
        })
      ).changed,
      true,
    );
  });

  test("a mark that waits behind an edit of the reservation runs after it, and sees it", async () => {
    const { id } = await reservation("confirmed");
    const client = reservationsClient(session());
    const { preparationToken } = await client.get({ id });
    const later = "2030-06-05 09:00:00";

    const [stale] = await raceOnOpenTransaction(
      database,
      async (holder) => {
        await holder.query("SELECT id FROM reservations WHERE id = ? FOR UPDATE", [id]);
        await holder.query("UPDATE reservations SET end_date = ? WHERE id = ?", [later, id]);
      },
      [() => client.setPrepared({ id, prepared: true, preparationToken }).catch((error) => error)],
    );
    assert.equal(
      (stale as { data?: { code?: string } }).data?.code,
      "RESERVATION_PREPARATION_CHANGED",
      "the token it read is older than the edit it waited for",
    );
    assert.equal((await rowOf(id)).preparedAt, null);

    // An edit that waits behind a mark clears it once the mark commits.
    const [cleared] = await raceOnOpenTransaction(
      database,
      async (holder) => {
        await holder.query("SELECT id FROM reservations WHERE id = ? FOR UPDATE", [id]);
        await holder.query(
          "UPDATE reservations SET prepared_at = NOW(), prepared_by = ? WHERE id = ?",
          [OWNER, id],
        );
      },
      [
        () =>
          louezDb.db.transaction((tx) =>
            preparation.clearReservationPreparation(tx, {
              storeId: STORE,
              reservationIds: [id],
              reason: "dates_changed",
              userId: OWNER,
            }),
          ),
      ],
    );
    assert.deepEqual(cleared, [id]);
    assert.equal((await rowOf(id)).preparedAt, null);
  });

  // --- What clears the mark -------------------------------------------------

  test("a writer that changes the lines, units or dates clears the mark, with the reason; one that changes none keeps it", async () => {
    const { id, itemId } = await reservation("confirmed");
    const [line] = await louezDb.db
      .select({ productId: louezDb.reservationItems.productId })
      .from(louezDb.reservationItems)
      .where(orm.eq(louezDb.reservationItems.id, itemId));
    const unitId = nextId("rp_unt");
    await louezDb.db
      .insert(louezDb.productUnits)
      .values({ id: unitId, productId: line?.productId ?? "", identifier: "K-9" });

    const write = (change: (tx: import("@louez/db").Transaction) => Promise<unknown>) =>
      louezDb.db.transaction(async (tx) => {
        const before = await preparation.readMarkedPreparation(tx, STORE, id);
        await change(tx);
        await preparation.clearChangedPreparation(tx, {
          storeId: STORE,
          reservationId: id,
          before,
          userId: OWNER,
        });
      });

    const reasons: unknown[] = [];
    const cases: Array<[string | null, (tx: import("@louez/db").Transaction) => Promise<unknown>]> =
      [
        [
          null,
          (tx) =>
            tx
              .update(louezDb.reservations)
              .set({ internalNotes: "Ring twice" })
              .where(orm.eq(louezDb.reservations.id, id)),
        ],
        [
          "units_changed",
          (tx) =>
            tx.insert(louezDb.reservationItemUnits).values({
              id: nextId("rp_asg"),
              reservationItemId: itemId,
              productUnitId: unitId,
              identifierSnapshot: "K-9",
            }),
        ],
        [
          "items_changed",
          (tx) =>
            tx
              .update(louezDb.reservationItems)
              .set({ quantity: 3 })
              .where(orm.eq(louezDb.reservationItems.id, itemId)),
        ],
        [
          "dates_changed",
          (tx) =>
            tx
              .update(louezDb.reservations)
              .set({ startDate: new Date("2030-06-02T09:00:00Z") })
              .where(orm.eq(louezDb.reservations.id, id)),
        ],
      ];
    for (const [reason, change] of cases) {
      await markDirectly(id);
      await write(change);
      const row = await rowOf(id);
      assert.equal(row.preparedAt === null, reason !== null, `${reason ?? "no change"}`);
      if (reason) {
        assert.equal(row.preparedBy, null);
        reasons.push(reason);
      }
    }
    assert.deepEqual(
      (await historyOf(id)).map((entry) => entry.metadata?.reason).sort(),
      [...reasons].sort(),
    );
    assert.ok((await historyOf(id)).every((entry) => entry.userId === OWNER));

    // Not marked: nothing to read, nothing written.
    await write((tx) =>
      tx
        .update(louezDb.reservationItems)
        .set({ quantity: 4 })
        .where(orm.eq(louezDb.reservationItems.id, itemId)),
    );
    assert.equal((await historyOf(id)).length, reasons.length);

    // Picked up, the mark is history: a later change leaves it.
    const ongoing = await reservation("ongoing");
    await markDirectly(ongoing.id);
    const cleared = await louezDb.db.transaction((tx) =>
      preparation.clearReservationPreparation(tx, {
        storeId: STORE,
        reservationIds: [ongoing.id],
        reason: "dates_changed",
        userId: null,
      }),
    );
    assert.deepEqual(cleared, []);
    assert.notEqual((await rowOf(ongoing.id)).preparedAt, null);
  });

  async function definition(
    scope: "customer" | "item",
    options: {
      isRequired?: boolean;
      collectMode?: "never" | "optional" | "required";
      productIds?: string[];
    } = {},
  ) {
    const id = nextId("rp_def");
    await louezDb.db.insert(louezDb.customerFieldDefinitions).values({
      id,
      storeId: STORE,
      key: id,
      label: id,
      type: "text",
      section: "",
      scope,
      isRequired: options.isRequired ?? false,
      collectMode: options.collectMode ?? "never",
      targetMode: options.productIds ? "products" : "all",
    });
    for (const productId of options.productIds ?? []) {
      await louezDb.db.insert(louezDb.customerFieldTargets).values({
        id: nextId("rp_tgt"),
        storeId: STORE,
        definitionId: id,
        targetType: "product",
        targetId: productId,
      });
    }
    return id;
  }

  test("a required detail of a rented unit clears the mark; an optional one, or the same value, keeps it", async () => {
    const { id, itemId } = await reservation("confirmed");
    const required = await definition("item", { collectMode: "required" });
    const optional = await definition("item", { collectMode: "optional" });
    const save = (values: Record<string, string>) =>
      louezDb.db.transaction((tx) =>
        customerFieldsOnline.saveReservationItemDetails(tx, {
          storeId: STORE,
          reservationId: id,
          items: [
            {
              reservationItemId: itemId,
              managedDefinitionIds: [required, optional],
              managesParticipantName: false,
              units: [{ unitIndex: 0, participantName: null, values }],
            },
          ],
        }),
      );

    await save({ [required]: "42" });
    await markDirectly(id);
    await save({ [required]: "42", [optional]: "blue" });
    await save({ [required]: "42" });
    assert.notEqual((await rowOf(id)).preparedAt, null, "an optional detail keeps the mark");

    await save({ [required]: "44" });
    assert.equal((await rowOf(id)).preparedAt, null);
    assert.deepEqual(
      (await historyOf(id)).map((entry) => entry.metadata),
      [{ reason: "details_changed" }],
    );
  });

  test("a required field of the customer record clears the marks of the reservations it concerns", async () => {
    const kayak = await product();
    const bike = await product();
    const onKayak = await reservation("confirmed", { productId: kayak });
    const onBike = await reservation("confirmed", { productId: bike });
    const required = await definition("customer", { isRequired: true });
    const askedForKayaks = await definition("customer", {
      collectMode: "required",
      productIds: [kayak],
    });
    const optional = await definition("customer");
    const definitions = await customerFields.listCustomerFieldDefinitions(STORE, {
      scope: "customer",
    });
    const save = (values: Record<string, string>, mode?: "overwrite" | "fillEmpty") =>
      louezDb.db.transaction((tx) =>
        customerFields.saveCustomerFieldValues(tx, {
          storeId: STORE,
          customerId: CUSTOMER,
          values,
          definitions,
          mode,
        }),
      );
    const prepared = async () => ({
      kayak: (await rowOf(onKayak.id)).preparedAt !== null,
      bike: (await rowOf(onBike.id)).preparedAt !== null,
    });

    await save({ [required]: "AB-1", [askedForKayaks]: "B" });
    await markDirectly(onKayak.id);
    await markDirectly(onBike.id);

    await save({ [optional]: "note", [required]: "AB-1" });
    await save({ [required]: "ZZ-9" }, "fillEmpty");
    assert.deepEqual(await prepared(), { kayak: true, bike: true }, "nothing required changed");

    await save({ [askedForKayaks]: "C" });
    assert.deepEqual(await prepared(), { kayak: false, bike: true }, "it concerns the kayak only");

    await markDirectly(onKayak.id);
    await save({ [required]: "" });
    assert.deepEqual(await prepared(), { kayak: false, bike: false }, "cleared: a change too");
    for (const { id } of [onKayak, onBike]) {
      assert.ok(
        (await historyOf(id)).every((entry) => entry.metadata?.reason === "details_changed"),
      );
    }
  });

  test("a token read before a required detail changed is refused: a field of the record, a detail of a unit", async () => {
    const { id, itemId } = await reservation("confirmed");
    const onRecord = await definition("customer", { isRequired: true });
    const onUnit = await definition("item", { collectMode: "required" });
    const optional = await definition("customer");
    const definitions = await customerFields.listCustomerFieldDefinitions(STORE, {
      scope: "customer",
    });
    const saveRecord = (values: Record<string, string>) =>
      louezDb.db.transaction((tx) =>
        customerFields.saveCustomerFieldValues(tx, {
          storeId: STORE,
          customerId: CUSTOMER,
          values,
          definitions,
        }),
      );
    const saveUnit = (value: string) =>
      louezDb.db.transaction((tx) =>
        customerFieldsOnline.saveReservationItemDetails(tx, {
          storeId: STORE,
          reservationId: id,
          items: [
            {
              reservationItemId: itemId,
              managedDefinitionIds: [onUnit],
              managesParticipantName: false,
              units: [{ unitIndex: 0, participantName: null, values: { [onUnit]: value } }],
            },
          ],
        }),
      );
    const client = reservationsClient(session());

    // Neither marked nor marked: the change counts, and the token read before it is stale.
    for (const change of [() => saveRecord({ [onRecord]: "AB-1" }), () => saveUnit("42")]) {
      const { preparationToken } = await client.get({ id });
      await change();
      await rejects(
        client.setPrepared({ id, prepared: true, preparationToken }),
        "RESERVATION_PREPARATION_CHANGED",
      );
    }

    // A change of nothing required leaves the token as read.
    const { preparationToken } = await client.get({ id });
    await saveRecord({ [optional]: "note", [onRecord]: "AB-1" });
    await saveUnit("42");
    assert.equal((await client.get({ id })).preparationToken, preparationToken);
    assert.equal(
      (await client.setPrepared({ id, prepared: true, preparationToken })).changed,
      true,
    );
  });

  test("a required native field of the customer record clears the mark and stales the token; an optional one does not", async () => {
    const profile = {
      collectMode: "never" as const,
      targetMode: "all" as const,
      targets: [],
      customerEditable: false,
    };
    await setSettings({
      ...preparing,
      customerProfile: {
        birthDate: { ...profile, visibility: "required" },
        acquisitionSource: { ...profile, visibility: "optional" },
        socialLinks: { ...profile, visibility: "hidden" },
      },
    });
    const { id } = await reservation("confirmed");
    const client = reservationsClient(session());
    const save = (values: { birthDate?: string | null; acquisitionSource?: "word_of_mouth" }) =>
      louezDb.db.transaction((tx) =>
        profileFields.saveCustomerProfileValues(tx, {
          storeId: STORE,
          customerId: CUSTOMER,
          values,
          mode: "overwrite",
        }),
      );

    await client.setPrepared({ id, prepared: true });
    await save({ acquisitionSource: "word_of_mouth" });
    assert.notEqual((await rowOf(id)).preparedAt, null, "an optional field keeps the mark");

    const { preparationToken } = await client.get({ id });
    await save({ birthDate: "1990-04-12" });
    assert.equal((await rowOf(id)).preparedAt, null);
    assert.deepEqual(
      (await historyOf(id)).filter((entry) => entry.type === "preparation_cleared"),
      [{ type: "preparation_cleared", userId: null, metadata: { reason: "details_changed" } }],
    );
    await rejects(
      client.setPrepared({ id, prepared: true, preparationToken }),
      "RESERVATION_PREPARATION_CHANGED",
    );
  });

  test("a required field of all products concerns a reservation of typed-in lines only", async () => {
    const { id } = await reservation("confirmed", { customLine: true });
    const required = await definition("customer", { isRequired: true });
    const definitions = await customerFields.listCustomerFieldDefinitions(STORE, {
      scope: "customer",
    });
    await markDirectly(id);
    await louezDb.db.transaction((tx) =>
      customerFields.saveCustomerFieldValues(tx, {
        storeId: STORE,
        customerId: CUSTOMER,
        values: { [required]: "AB-1" },
        definitions,
      }),
    );
    assert.equal((await rowOf(id)).preparedAt, null);
    assert.deepEqual(
      (await historyOf(id)).map((entry) => entry.metadata),
      [{ reason: "details_changed" }],
    );
  });

  test("a change of the customer record never waits for a pending reservation a checkout holds", async () => {
    const pending = await reservation("pending");
    const confirmed = await reservation("confirmed");
    const required = await definition("customer", { isRequired: true });
    const definitions = await customerFields.listCustomerFieldDefinitions(STORE, {
      scope: "customer",
    });

    // A checkout resuming its pending booking holds it, and would wait for the customer next.
    const checkout = await database.connect();
    try {
      await checkout.beginTransaction();
      await checkout.query("SELECT id FROM reservations WHERE id = ? FOR UPDATE", [pending.id]);
      const save = louezDb.db.transaction((tx) =>
        customerFields.saveCustomerFieldValues(tx, {
          storeId: STORE,
          customerId: CUSTOMER,
          values: { [required]: "EF-3" },
          definitions,
        }),
      );
      const outcome = await Promise.race([
        save.then(() => "saved"),
        new Promise((resolve) => setTimeout(() => resolve("waiting"), 5_000)),
      ]);
      assert.equal(outcome, "saved", "the pending reservation is neither locked nor waited for");
    } finally {
      await checkout.rollback();
      await checkout.end();
    }
    assert.equal((await rowOf(pending.id)).detailsRevision, 0, "a pending one is not touched");
    assert.equal((await rowOf(confirmed.id)).detailsRevision, 1);
  });

  test("a value changed by another writer while this one waits for the customer is still a change (A, B, then A)", async () => {
    const profile = {
      collectMode: "never" as const,
      targetMode: "all" as const,
      targets: [],
      customerEditable: false,
    };
    await setSettings({
      ...preparing,
      customerProfile: {
        birthDate: { ...profile, visibility: "required" },
        acquisitionSource: { ...profile, visibility: "optional" },
        socialLinks: { ...profile, visibility: "hidden" },
      },
    });
    const { id } = await reservation("confirmed");
    const required = await definition("customer", { isRequired: true });
    const definitions = await customerFields.listCustomerFieldDefinitions(STORE, {
      scope: "customer",
    });
    await louezDb.db.transaction((tx) =>
      customerFields.saveCustomerFieldValues(tx, {
        storeId: STORE,
        customerId: CUSTOMER,
        values: { [required]: "A" },
        definitions,
      }),
    );
    await louezDb.db
      .update(louezDb.customers)
      .set({ birthDate: "1980-01-01" })
      .where(orm.eq(louezDb.customers.id, CUSTOMER));
    await markDirectly(id);
    const counted = (await rowOf(id)).detailsRevision;

    // Another writer holds the customer and writes B; this one writes A back once it is done.
    await raceOnOpenTransaction(
      database,
      async (holder) => {
        await holder.query("SELECT id FROM customers WHERE id = ? FOR UPDATE", [CUSTOMER]);
        await holder.query(
          "UPDATE customer_field_values SET value = 'B' WHERE customer_id = ? AND definition_id = ?",
          [CUSTOMER, required],
        );
      },
      [
        () =>
          louezDb.db.transaction((tx) =>
            customerFields.saveCustomerFieldValues(tx, {
              storeId: STORE,
              customerId: CUSTOMER,
              values: { [required]: "A" },
              definitions,
            }),
          ),
      ],
    );
    let row = await rowOf(id);
    assert.equal(row.preparedAt, null, "B then A is a change: the mark is cleared");
    assert.equal(row.detailsRevision, counted + 1);

    await markDirectly(id);
    await raceOnOpenTransaction(
      database,
      async (holder) => {
        await holder.query("SELECT id FROM customers WHERE id = ? FOR UPDATE", [CUSTOMER]);
        await holder.query("UPDATE customers SET birth_date = '1999-09-09' WHERE id = ?", [
          CUSTOMER,
        ]);
      },
      [
        () =>
          louezDb.db.transaction((tx) =>
            profileFields.saveCustomerProfileValues(tx, {
              storeId: STORE,
              customerId: CUSTOMER,
              values: { birthDate: "1980-01-01" },
              mode: "overwrite",
            }),
          ),
      ],
    );
    row = await rowOf(id);
    assert.equal(row.preparedAt, null, "a native field: the same");
    assert.equal(row.detailsRevision, counted + 2);
  });

  // --- The inspection a store requires --------------------------------------

  test("a required inspection is enforced on the server, at pickup and at return, a draft never counting; optional and recommended never block", async () => {
    const withInspection = (mode: "optional" | "recommended" | "required", enabled = true) =>
      setSettings({
        ...settings,
        inspection: {
          enabled,
          mode,
          requireCustomerSignature: false,
          autoGeneratePdf: false,
          maxPhotosPerItem: 5,
        },
      });
    const inspect = (
      reservationId: string,
      type: "departure" | "return",
      status: "draft" | "completed" | "signed",
    ) =>
      louezDb.db.insert(louezDb.inspections).values({
        id: nextId("rp_ins"),
        storeId: STORE,
        reservationId,
        type,
        status,
      });
    /** The team finishes the draft: completed, or signed by the customer. */
    const finish = (reservationId: string, status: "completed" | "signed") =>
      louezDb.db
        .update(louezDb.inspections)
        .set({ status })
        .where(orm.eq(louezDb.inspections.reservationId, reservationId));

    await withInspection("required");
    const { id } = await reservation("confirmed");
    const key = await apiKey();
    for (const context of [session(), key]) {
      const refusal = await rejects(
        reservationsClient(context).updateStatus({ id, status: "ongoing" }),
        "INSPECTION_REQUIRED",
      );
      assert.equal(refusal.data.details?.type, "departure");
    }
    assert.equal((await rowOf(id)).status, "confirmed");

    // Another store's departure inspection counts for nothing here.
    await louezDb.db.insert(louezDb.inspections).values({
      id: nextId("rp_ins"),
      storeId: OTHER_STORE,
      reservationId: id,
      type: "departure",
      status: "completed",
    });
    await rejects(
      reservationsClient(session()).updateStatus({ id, status: "ongoing" }),
      "INSPECTION_REQUIRED",
    );
    await louezDb.db.delete(louezDb.inspections);

    // A draft, started and never finished, is no inspection yet.
    await inspect(id, "departure", "draft");
    for (const context of [session(), key]) {
      const refusal = await rejects(
        reservationsClient(context).updateStatus({ id, status: "ongoing" }),
        "INSPECTION_REQUIRED",
      );
      assert.equal(refusal.data.details?.type, "departure");
    }
    await finish(id, "completed");
    assert.equal(
      (await reservationsClient(key).updateStatus({ id, status: "ongoing" })).to,
      "ongoing",
    );
    const refusal = await rejects(
      reservationsClient(session()).updateStatus({ id, status: "completed" }),
      "INSPECTION_REQUIRED",
    );
    assert.equal(refusal.data.details?.type, "return");
    await louezDb.db.delete(louezDb.inspections);
    await inspect(id, "return", "draft");
    const draftRefusal = await rejects(
      reservationsClient(key).updateStatus({ id, status: "completed" }),
      "INSPECTION_REQUIRED",
    );
    assert.equal(draftRefusal.data.details?.type, "return");
    assert.equal((await rowOf(id)).status, "ongoing");
    await finish(id, "signed");
    assert.equal(
      (await reservationsClient(session()).updateStatus({ id, status: "completed" })).to,
      "completed",
    );

    for (const [mode, enabled] of [
      ["optional", true],
      ["recommended", true],
      ["required", false],
    ] as const) {
      await withInspection(mode, enabled);
      const free = await reservation("confirmed");
      const client = reservationsClient(session());
      assert.equal((await client.updateStatus({ id: free.id, status: "ongoing" })).to, "ongoing");
      assert.equal(
        (await client.updateStatus({ id: free.id, status: "completed" })).to,
        "completed",
      );
    }
  });

  test("long after its end, a person in the dashboard closes a reservation without what the store requires, and it is recorded", async () => {
    await setSettings({
      ...settings,
      contractSignatureMode: "required",
      inspection: {
        enabled: true,
        mode: "required",
        requireCustomerSignature: false,
        autoGeneratePdf: false,
        maxPhotosPerItem: 5,
      },
    });
    const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const client = reservationsClient(session());

    // Late by a few days: the store's rules hold, whatever the flag.
    const late = await reservation("ongoing", { start: daysAgo(8), end: daysAgo(6) });
    assert.equal((await client.get({ id: late.id })).missingInspection, "return");
    await rejects(
      client.updateStatus({ id: late.id, status: "completed", catchUp: true }),
      "INSPECTION_REQUIRED",
    );

    const old = await reservation("confirmed", { start: daysAgo(150), end: daysAgo(148) });
    assert.equal((await client.get({ id: old.id })).missingInspection, "departure");
    // Never without asking for it, and never for a key.
    await rejects(client.updateStatus({ id: old.id, status: "ongoing" }), "CONTRACT_UNSIGNED");
    await rejects(
      reservationsClient(await apiKey()).updateStatus({
        id: old.id,
        status: "ongoing",
        catchUp: true,
      }),
      "CONTRACT_UNSIGNED",
    );
    assert.equal((await rowOf(old.id)).status, "confirmed");

    await client.updateStatus({ id: old.id, status: "ongoing", catchUp: true });
    assert.equal((await client.get({ id: old.id })).missingInspection, "return");
    await rejects(client.updateStatus({ id: old.id, status: "completed" }), "INSPECTION_REQUIRED");
    await client.updateStatus({ id: old.id, status: "completed", catchUp: true });

    const { status, missingInspection, activity } = await client.get({ id: old.id });
    assert.equal(status, "completed");
    assert.equal(missingInspection, null);
    const metadataOf = (type: string) =>
      activity.find((entry) => entry.activityType === type)?.metadata;
    assert.equal(metadataOf("picked_up")?.contractUnsigned, true);
    assert.equal(metadataOf("picked_up")?.inspectionSkipped, "departure");
    assert.equal(metadataOf("returned")?.inspectionSkipped, "return");
  });

  test("a reservation of typed-in lines only has nothing to inspect: a required inspection does not hold it", async () => {
    await setSettings({
      ...settings,
      inspection: {
        enabled: true,
        mode: "required",
        requireCustomerSignature: false,
        autoGeneratePdf: false,
        maxPhotosPerItem: 5,
      },
    });
    const typed = await reservation("confirmed", { customLine: true });
    const client = reservationsClient(session());
    assert.equal((await client.updateStatus({ id: typed.id, status: "ongoing" })).to, "ongoing");
    assert.equal(
      (await client.updateStatus({ id: typed.id, status: "completed" })).to,
      "completed",
    );

    // A line of a product deleted since is none either, as the inspection's page lists them.
    const gone = await reservation("confirmed");
    await louezDb.db
      .delete(louezDb.products)
      .where(
        orm.inArray(
          louezDb.products.id,
          louezDb.db
            .select({ id: louezDb.reservationItems.productId })
            .from(louezDb.reservationItems)
            .where(orm.eq(louezDb.reservationItems.id, gone.itemId)),
        ),
      );
    assert.equal((await client.updateStatus({ id: gone.id, status: "ongoing" })).to, "ongoing");

    const catalog = await reservation("confirmed");
    await rejects(
      client.updateStatus({ id: catalog.id, status: "ongoing" }),
      "INSPECTION_REQUIRED",
    );
  });

  test("a reservation not marked prepared is still picked up: the mark never blocks, and stays as history", async () => {
    const unprepared = await reservation("confirmed");
    const client = reservationsClient(session());
    assert.equal(
      (await client.updateStatus({ id: unprepared.id, status: "ongoing" })).to,
      "ongoing",
    );

    const prepared = await reservation("confirmed");
    await client.setPrepared({ id: prepared.id, prepared: true });
    assert.equal((await client.updateStatus({ id: prepared.id, status: "ongoing" })).to, "ongoing");
    assert.notEqual((await rowOf(prepared.id)).preparedAt, null);
  });
});

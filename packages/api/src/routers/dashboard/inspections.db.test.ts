import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { after, before, describe, mock, test } from "node:test";

import { and, eq } from "drizzle-orm";

import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";

import { createMemoryStorage } from "../../platform/memory-storage";
import type { ApiEvent } from "../../platform/ports";
import { createTestNewStores } from "../../platform/test-new-stores";
import { createTestUrls } from "../../platform/test-urls";

process.env.AUTH_SECRET ??= "inspections-test-secret";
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
          return id ? { user: { id, email: `${id}@ins.test` } } : null;
        },
      },
    },
  },
});

// An inspection from the dashboard's wizard: drafted, completed, then signed,
// by any member of the store, and never one of another store's.

const OWNER = "ins_owner_user_000001";
const MEMBER = "ins_member_user_00001";
const STORE = "ins_store_a_000000001";
const OTHER_STORE = "ins_store_b_000000001";
const PRODUCT = "ins_product_000000001";
const UNIT = "ins_unit_000000000001";
const CUSTOMER = "ins_customer_00000001";
const SIGNATURE = `data:image/png;base64,${"a".repeat(200)}`;

describe("inspection procedures (database)", { skip: skipWithoutTestDatabase() }, () => {
  let database: TestDatabase;
  let louezDb: typeof import("@louez/db");
  let orpc: typeof import("@orpc/server");
  let router: typeof import("./inspections").dashboardInspectionsRouter;
  const events: ApiEvent[] = [];
  const dispatched: string[] = [];

  before(async () => {
    database = await createTestDatabase("api_inspections");
    louezDb = await import("@louez/db");
    orpc = await import("@orpc/server");
    ({ dashboardInspectionsRouter: router } = await import("./inspections"));
    const { db } = louezDb;

    await db.insert(louezDb.users).values([
      { id: OWNER, email: "owner@ins.test" },
      { id: MEMBER, email: "member@ins.test" },
    ]);
    await db.insert(louezDb.stores).values([
      { id: STORE, userId: OWNER, name: "Inspections", slug: "ins-store" },
      { id: OTHER_STORE, userId: OWNER, name: "Other", slug: "ins-other" },
    ]);
    await db.insert(louezDb.storeMembers).values([
      { storeId: STORE, userId: OWNER, role: "owner" },
      { storeId: OTHER_STORE, userId: OWNER, role: "owner" },
      { storeId: STORE, userId: MEMBER, role: "member" },
    ]);
    await db.insert(louezDb.products).values({
      id: PRODUCT,
      storeId: STORE,
      name: "Kayak",
      price: "10.00",
      pricingMode: "day",
    });
    await db
      .insert(louezDb.productUnits)
      .values({ id: UNIT, productId: PRODUCT, identifier: "K-1" });
    await db.insert(louezDb.customers).values({
      id: CUSTOMER,
      storeId: STORE,
      email: "ada@ins.test",
      firstName: "Ada",
      lastName: "Lovelace",
    });
  });

  after(async () => {
    await louezDb?.db.$client.end();
    await database?.drop();
  });

  let counter = 0;
  /** A reservation with one line and its unit. */
  async function reservation(isTest = false) {
    const suffix = String(++counter).padStart(6, "0");
    const reservationId = `ins_reservation${suffix}`;
    const reservationItemId = `ins_res_line_00${suffix}`;
    await louezDb.db.insert(louezDb.reservations).values({
      id: reservationId,
      storeId: STORE,
      customerId: CUSTOMER,
      number: `ins-${suffix}`,
      status: "ongoing",
      isTest,
      startDate: new Date("2031-05-10T09:00:00.000Z"),
      endDate: new Date("2031-05-12T09:00:00.000Z"),
      subtotalAmount: "10.00",
      depositAmount: "0.00",
      totalAmount: "10.00",
    });
    await louezDb.db.insert(louezDb.reservationItems).values({
      id: reservationItemId,
      reservationId,
      productId: PRODUCT,
      quantity: 1,
      unitPrice: "10.00",
      depositPerUnit: "0.00",
      totalPrice: "10.00",
      productSnapshot: { name: "Kayak", description: null, images: [] },
    });
    await louezDb.db.insert(louezDb.reservationItemUnits).values({
      reservationItemId,
      productUnitId: UNIT,
      identifierSnapshot: "K-1",
    });
    return { reservationId, reservationItemId };
  }

  /** The procedures, as a signed-in user of a store calls them. */
  function client(userId: string, storeId = STORE) {
    events.length = 0;
    dispatched.length = 0;
    return orpc.createRouterClient(router, {
      path: ["dashboard", "inspections"],
      context: {
        headers: new Headers({
          [SESSION_HEADER]: userId,
          cookie: `louez_active_store=${storeId}`,
        }),
        transport: "rpc",
        ports: {
          planFeatures: async () => ({ apiAccess: true }),
          runReservationEffects: async () => {},
          insurance: { createContract: async () => null, cancelContract: async () => {} },
          newStores: createTestNewStores(),
          dispatchEffects: (ids: readonly string[]) => {
            dispatched.push(...ids);
          },
          storage: createMemoryStorage(),
          urls: createTestUrls(),
          afterCommit: (event: ApiEvent) => {
            events.push(event);
          },
        },
      },
    });
  }

  const codeOf = (call: Promise<unknown>) =>
    call.then(
      () => "done",
      (error: { code?: string; data?: { code?: string } }) =>
        error.data?.code ?? error.code ?? String(error),
    );

  const draft = (ids: { reservationId: string; reservationItemId: string }) => ({
    reservationId: ids.reservationId,
    type: "return" as const,
    items: [
      {
        reservationItemId: ids.reservationItemId,
        productUnitId: UNIT,
        overallCondition: "damaged" as const,
        photos: [{ key: "hull.webp" }],
      },
    ],
  });

  const inspectionOf = async (id: string) =>
    (await louezDb.db.select().from(louezDb.inspections).where(eq(louezDb.inspections.id, id)))[0];

  test("a member drafts, completes and signs a return, and is told of the damaged unit", async () => {
    const ids = await reservation();
    const { inspectionId } = await client(MEMBER).create(draft(ids));
    const drafted = await inspectionOf(inspectionId);
    assert.equal(drafted?.status, "draft");
    assert.equal(drafted.performedById, MEMBER, "the member who did it, not the owner");
    assert.deepEqual(events, [
      {
        type: "inspection.changed",
        store: { id: STORE, name: "Inspections", slug: "ins-store", ownerUserId: OWNER },
        reservationId: ids.reservationId,
        inspectionType: "return",
        step: "created",
        facts: { item_count: 1, photo_count: 1 },
      },
    ]);
    const [photo] = await louezDb.db
      .select({ key: louezDb.inspectionPhotos.photoKey, url: louezDb.inspectionPhotos.photoUrl })
      .from(louezDb.inspectionPhotos)
      .innerJoin(
        louezDb.inspectionItems,
        eq(louezDb.inspectionItems.id, louezDb.inspectionPhotos.inspectionItemId),
      )
      .where(eq(louezDb.inspectionItems.inspectionId, inspectionId));
    assert.equal(photo?.key, `${STORE}/inspections/hull.webp`);
    assert.ok(photo.url.endsWith(`/${STORE}/inspections/hull.webp`));

    assert.equal(await codeOf(client(MEMBER).create(draft(ids))), "INSPECTION_ALREADY_EXISTS");

    const outcome = { inspectionId, hasDamage: true, damageDescription: "Hull scratched" };
    const completed = await client(MEMBER).complete({ ...outcome, estimatedDamageCost: 40 });
    assert.deepEqual(completed.repairDowntimeSuggestion, {
      units: [{ id: UNIT, identifier: "K-1", productName: "Kayak", productId: PRODUCT }],
    });
    assert.equal((await inspectionOf(inspectionId))?.status, "completed");
    assert.equal(await codeOf(client(MEMBER).complete(outcome)), "INSPECTION_ALREADY_COMPLETED");

    await client(MEMBER).sign({ inspectionId, customerSignature: SIGNATURE });
    const signed = await inspectionOf(inspectionId);
    assert.equal(signed?.status, "signed");
    assert.equal(signed.customerSignature, SIGNATURE);
    assert.equal(
      await codeOf(client(MEMBER).sign({ inspectionId, customerSignature: SIGNATURE })),
      "INSPECTION_ALREADY_SIGNED",
    );

    const activity = await louezDb.db
      .select({
        type: louezDb.reservationActivity.activityType,
        userId: louezDb.reservationActivity.userId,
      })
      .from(louezDb.reservationActivity)
      .where(eq(louezDb.reservationActivity.reservationId, ids.reservationId));
    assert.deepEqual(new Set(activity.map((row) => row.userId)), new Set([MEMBER]));
    assert.deepEqual(activity.map((row) => row.type).sort(), [
      "inspection_damage_detected",
      "inspection_return_completed",
      "inspection_return_started",
      "inspection_signed",
    ]);
  });

  test("another store's reservation and inspection are not found", async () => {
    const ids = await reservation();
    assert.equal(
      await codeOf(client(OWNER, OTHER_STORE).create(draft(ids))),
      "RESERVATION_NOT_FOUND",
    );
    const { inspectionId } = await client(OWNER).create(draft(ids));
    const other = client(OWNER, OTHER_STORE);
    assert.equal(
      await codeOf(other.complete({ inspectionId, hasDamage: false })),
      "INSPECTION_NOT_FOUND",
    );
    assert.equal(
      await codeOf(other.sign({ inspectionId, customerSignature: SIGNATURE })),
      "INSPECTION_NOT_FOUND",
    );
    assert.equal((await inspectionOf(inspectionId))?.status, "draft");
    assert.deepEqual(events, []);
  });

  test("a line of another reservation, or a signature too large, writes nothing", async () => {
    const ids = await reservation();
    const { reservationItemId } = await reservation();
    assert.equal(
      await codeOf(client(OWNER).create(draft({ ...ids, reservationItemId }))),
      "INSPECTION_ITEM_INVALID",
    );
    const { inspectionId } = await client(OWNER).create(draft(ids));
    assert.equal(
      await codeOf(client(OWNER).sign({ inspectionId, customerSignature: "a".repeat(500_001) })),
      "BAD_REQUEST",
    );
    assert.equal((await inspectionOf(inspectionId))?.status, "draft");
  });

  test("a test reservation's inspection sends its own event and suggests no downtime", async () => {
    const ids = await reservation(true);
    const { inspectionId } = await client(MEMBER).create(draft(ids));
    const completed = await client(MEMBER).complete({ inspectionId, hasDamage: true });
    assert.equal(completed.repairDowntimeSuggestion, null);
    assert.equal(dispatched.length, 1);
    const effects = await louezDb.db
      .select({ payload: louezDb.apiEffects.payload })
      .from(louezDb.apiEffects)
      .where(
        and(
          eq(louezDb.apiEffects.storeId, STORE),
          eq(louezDb.apiEffects.type, "testReservation.analytics"),
        ),
      );
    // Counted on who inspects, not on the store's owner.
    const payloads = effects.map(({ payload }) => JSON.stringify(payload));
    assert.equal(payloads.length, 2);
    for (const action of ["inspection_return_created", "inspection_return_completed"]) {
      assert.ok(
        payloads.some((payload) => payload.includes(MEMBER) && payload.includes(`"${action}"`)),
        action,
      );
    }
  });

  test("the inspection rules need manage_settings, and keep the other settings", async () => {
    const rules = {
      enabled: true,
      mode: "required" as const,
      requireCustomerSignature: true,
      autoGeneratePdf: false,
      maxPhotosPerItem: 5,
    };
    assert.equal(await codeOf(client(MEMBER).updateSettings(rules)), "PERMISSION_DENIED");
    await louezDb.db
      .update(louezDb.stores)
      .set({ settings: { reservationMode: "payment", advanceNoticeMinutes: 30 } })
      .where(eq(louezDb.stores.id, STORE));
    await client(OWNER).updateSettings(rules);
    const [row] = await louezDb.db
      .select({ settings: louezDb.stores.settings })
      .from(louezDb.stores)
      .where(eq(louezDb.stores.id, STORE));
    assert.deepEqual(row?.settings, {
      reservationMode: "payment",
      advanceNoticeMinutes: 30,
      inspection: rules,
    });
    assert.deepEqual(
      events.map((event) => event.type === "store.settingsUpdated" && event.section),
      ["inspections"],
    );
  });
});

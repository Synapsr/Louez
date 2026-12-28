import assert from "node:assert/strict";
import * as nodeModule from "node:module";
import { after, before, describe, test } from "node:test";

import { eq } from "drizzle-orm";

import { createTestUrls } from "@louez/api/platform/test-urls";
import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";

import type { createAITools } from "./tools";

// The assistant's tools on a migrated database.

// The status-change module the tools import pulls in "server-only".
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
    return next(specifier, context);
  },
});

const STORE = "store_ai_tools";
const USER = "user_ai_tools";
const SETTINGS = {
  reservationMode: "payment",
  minRentalMinutes: 60,
  maxRentalMinutes: null,
  advanceNoticeMinutes: 0,
  turnoverBufferMinutes: 0,
  currency: "EUR",
} as const;

type Tools = ReturnType<typeof createAITools>;

describe("assistant tools (database)", { skip: skipWithoutTestDatabase() }, () => {
  let database: TestDatabase;
  let louezDb: typeof import("@louez/db");
  let counter = 0;

  before(async () => {
    database = await createTestDatabase("ai_tools");
    // DATABASE_URL now points at the test database.
    louezDb = await import("@louez/db");
    await louezDb.db.insert(louezDb.users).values({ id: USER, email: "owner@ai.test" });
    await louezDb.db.insert(louezDb.stores).values({
      id: STORE,
      userId: USER,
      name: "AI tools",
      slug: "ai-tools",
      settings: SETTINGS,
    });
    await louezDb.db
      .insert(louezDb.storeMembers)
      .values({ storeId: STORE, userId: USER, role: "owner" });
  });

  after(async () => {
    await louezDb?.db.$client.end();
    await database?.drop();
  });

  /** 100.00 tax included, 10.00 of it insurance. */
  async function createReservation(): Promise<string> {
    const id = `res_ai_${++counter}`;
    // A fixture, so it may start in any status.
    await louezDb.db.insert(louezDb.reservations).values({
      id,
      storeId: STORE,
      customerId: "customer",
      number: id,
      status: "confirmed",
      startDate: new Date("2027-03-01T09:00:00Z"),
      endDate: new Date("2027-03-03T09:00:00Z"),
      subtotalAmount: "100.00",
      depositAmount: "0.00",
      totalAmount: "100.00",
      tulipInsuranceAmount: "10.00",
      currency: "USD",
    });
    await louezDb.db.insert(louezDb.reservationItems).values([
      {
        reservationId: id,
        productId: null,
        quantity: 1,
        unitPrice: "90.00",
        depositPerUnit: "0.00",
        totalPrice: "90.00",
        taxRate: "20.00",
        productSnapshot: { name: "Bike", description: null, images: [] },
      },
      {
        reservationId: id,
        productId: null,
        quantity: 1,
        unitPrice: "10.00",
        depositPerUnit: "0.00",
        totalPrice: "10.00",
        productSnapshot: { name: "Insurance", description: null, images: [] },
      },
    ]);
    return id;
  }

  const options = { toolCallId: "call", messages: [] };

  test("a customer's reservation history, ids and links show only to a user who may read reservations", async () => {
    // A reservation of the customer, for its history.
    const reservationId = await createReservation();
    await louezDb.db
      .insert(louezDb.customers)
      .values({
        id: "customer",
        storeId: STORE,
        email: "linked@ai.test",
        firstName: "Lea",
        lastName: "Link",
      })
      .onDuplicateKeyUpdate({ set: { firstName: "Lea" } });
    const aiTools = await import("./tools");
    const toolsWith = (permissions: Partial<Record<string, "none" | "read" | "write">>) =>
      aiTools.createAITools({
        storeId: STORE,
        userId: USER,
        storeName: "AI tools",
        timezone: "Europe/Paris",
        urls: createTestUrls(),
        permissions: {
          reservations: "read",
          products: "read",
          customers: "read",
          categories: "read",
          payments: "read",
          analytics: "read",
          settings: "read",
          ...permissions,
        },
      });
    const customerOf = async (scoped: Tools) => {
      const output = await scoped.get_customer.execute?.({ customerId: "customer" }, options);
      assert.ok(output && "customer" in output, JSON.stringify(output));
      return JSON.stringify(output);
    };

    const blind = await customerOf(toolsWith({ reservations: "none" }));
    assert.ok(blind.includes(`/dashboard/customers/customer?store=${STORE}`), blind);
    assert.ok(!blind.includes(reservationId), blind);
    assert.ok(!blind.includes("/dashboard/reservations/"), blind);
    // Only the fields the tool picks: nothing of the store's row.
    assert.ok(!blind.includes('"storeId"'), blind);

    const seeing = await customerOf(toolsWith({}));
    assert.ok(seeing.includes(`/dashboard/reservations/${reservationId}?store=${STORE}`), seeing);
  });

  test("a late return tells its fee before anything is recorded, then sends what the user decided", async () => {
    const sent: unknown[] = [];
    const estimated = { amount: "45.00", lateMinutes: 1620, suggestedOnly: false };
    let lateFee: object | null = {
      ruleSnapshot: { method: "fixed_per_day", amount: "22.50", graceMinutes: 60, cap: null },
      estimated,
    };
    const api = {
      reservations: {
        get: async () => ({ currency: "EUR", lateFee }),
        updateStatus: async (input: object) => {
          sent.push(input);
          return { id: "res_late", from: "ongoing", to: "completed", links: {}, warnings: [] };
        },
      },
    };
    const aiTools = await import("./tools");
    const tools = aiTools.createAITools({
      storeId: STORE,
      userId: USER,
      storeName: "AI tools",
      timezone: "Europe/Paris",
      urls: createTestUrls(),
      api: api as unknown as Parameters<typeof createAITools>[0]["api"],
      permissions: {
        reservations: "write",
        products: "none",
        customers: "none",
        categories: "none",
        payments: "none",
        analytics: "none",
        settings: "none",
      },
    });
    const complete = async (input: { lateFee?: { amount: string } } = {}) => {
      const output = await tools.update_reservation_status.execute?.(
        { reservationId: "res_late", status: "completed", ...input },
        options,
      );
      assert.ok(output && "success" in output);
      return output;
    };

    const asked = await complete();
    assert.equal(asked.success, false);
    assert.equal(asked.lateFee?.amount, "45.00");
    assert.deepEqual(sent, []);

    assert.equal((await complete({ lateFee: { amount: "20.00" } })).success, true);
    lateFee = null;
    assert.equal((await complete()).success, true);
    assert.deepEqual(sent, [
      { id: "res_late", status: "completed", lateFee: { amount: "20.00" } },
      { id: "res_late", status: "completed" },
    ]);
  });

  test("a product's kept delivery mode is said applied only while the store lets products set their own", async () => {
    // The product as the products procedures answer it; the store's delivery is read in the database.
    const stage = {
      id: "prd_ai_stage",
      name: "Stage",
      stockKind: "returnable",
      quantity: 1,
      deliveryMode: "delivery_only",
    };
    const api = {
      products: {
        list: async () => ({ items: [stage], counts: { all: 1 }, currency: "EUR" }),
        get: async () => stage,
      },
    };
    const setDelivery = (perProductDeliveryModeEnabled: boolean) =>
      louezDb.db
        .update(louezDb.stores)
        .set({
          latitude: "48.3904000",
          longitude: "-4.4861000",
          settings: {
            ...SETTINGS,
            delivery: {
              enabled: true,
              perProductDeliveryModeEnabled,
              mode: "optional",
              pricePerKm: 1,
              minimumFee: 5,
              maximumDistance: null,
              freeDeliveryThreshold: null,
            },
          },
        })
        .where(eq(louezDb.stores.id, STORE));
    const aiTools = await import("./tools");
    const tools = aiTools.createAITools({
      storeId: STORE,
      userId: USER,
      storeName: "AI tools",
      timezone: "Europe/Paris",
      urls: createTestUrls(),
      api: api as unknown as Parameters<typeof createAITools>[0]["api"],
      permissions: {
        reservations: "none",
        products: "read",
        customers: "none",
        categories: "none",
        payments: "none",
        analytics: "none",
        settings: "none",
      },
    });
    const deliveryOf = async () => {
      const listed = await tools.list_products.execute?.({}, options);
      const read = await tools.get_product.execute?.({ productId: stage.id }, options);
      assert.ok(listed && "products" in listed && read && "product" in read);
      const [item] = listed.products;
      assert.ok(item, JSON.stringify(listed));
      const facts = {
        deliveryMode: item.deliveryMode,
        deliveryModeApplies: item.deliveryModeApplies,
        handover: item.handover,
      };
      assert.deepEqual(
        {
          deliveryMode: read.product.deliveryMode,
          deliveryModeApplies: read.product.deliveryModeApplies,
          handover: read.product.handover,
        },
        facts,
        "both tools say the same",
      );
      return facts;
    };

    await setDelivery(false);
    assert.deepEqual(await deliveryOf(), {
      deliveryMode: "delivery_only",
      deliveryModeApplies: false,
      handover: null,
    });
    await setDelivery(true);
    assert.deepEqual(await deliveryOf(), {
      deliveryMode: "delivery_only",
      deliveryModeApplies: true,
      handover: "delivery required",
    });
  });
});

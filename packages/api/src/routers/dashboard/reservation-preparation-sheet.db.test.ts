import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { after, before, describe, mock, test } from "node:test";

import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";

import type { RouterClient } from "@orpc/server";

import type { BaseContext } from "../../context";

import { createMemoryStorage } from "../../platform/memory-storage";
import { createTestNewStores } from "../../platform/test-new-stores";
import { createTestUrls, TEST_APP_URL } from "../../platform/test-urls";

process.env.AUTH_SECRET ??= "preparation-sheet-test-secret";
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
          return id ? { user: { id, email: `${id}@ps.test` } } : null;
        },
      },
    },
  },
});

// A reservation's preparation sheet through its procedure, on the database:
// the dashboard's session, and API keys with their rights.

const OWNER = "ps_owner_user_000001";
const STORE = "ps_store_a_000000001";
const OTHER_STORE = "ps_store_b_000000001";
const CUSTOMER = "ps_customer_00000001";
const OTHER_CUSTOMER = "ps_customer_00000002";

const BIKE = "ps_prd_bike_00000001";
const HELMET = "ps_prd_helmet_000001";
const BASKET = "ps_prd_basket_000001";
const LOCK = "ps_prd_lock_00000001";
const BIKE_UNIT = "ps_unit_bike_0000001";

const RESERVATION = "ps_res_main_00000001";
const OTHER_RESERVATION = "ps_res_other_0000001";
const TEST_RESERVATION = "ps_res_test_00000001";
const LEGACY_RESERVATION = "ps_res_legacy_000001";
const COLLECTED_RESERVATION = "ps_res_collect_00001";
const BIKE_LINE = "ps_itm_bike_00000001";
const HELMET_LINE = "ps_itm_helmet_000001";
const BASKET_LINE = "ps_itm_basket_000001";
const CUSTOM_LINE = "ps_itm_custom_000001";

const HEIGHT = "ps_fld_height_000001";
const ID_NUMBER = "ps_fld_idnumber_0001";
const SHOE = "ps_fld_shoe_00000001";
const PASSPORT = "ps_fld_passport_0001";

const START = new Date("2030-06-01T07:30:00Z");
const END = new Date("2030-06-03T16:00:00Z");

describe("reservation preparation sheet (database)", { skip: skipWithoutTestDatabase() }, () => {
  let database: TestDatabase;
  let louezDb: typeof import("@louez/db");
  let orpc: typeof import("@orpc/server");
  let apiKeys: typeof import("../../services/api-keys");
  let router: typeof import("./reservations").dashboardReservationsRouter;

  const ports = {
    planFeatures: async () => ({ apiAccess: true }),
    storage: createMemoryStorage(),
    urls: createTestUrls(),
    afterCommit: () => {},
    runReservationEffects: async () => {},
    insurance: { createContract: async () => null, cancelContract: async () => {} },
    newStores: createTestNewStores(),
    dispatchEffects: () => {},
  };

  before(async () => {
    database = await createTestDatabase("api_preparation_sheet");
    louezDb = await import("@louez/db");
    orpc = await import("@orpc/server");
    apiKeys = await import("../../services/api-keys");
    ({ dashboardReservationsRouter: router } = await import("./reservations"));
    const db = louezDb.db;

    await db.insert(louezDb.users).values({ id: OWNER, email: "owner@ps.test" });
    await db.insert(louezDb.stores).values([
      {
        id: STORE,
        userId: OWNER,
        name: "Harbour Rentals",
        slug: "ps-store-a",
        settings: {
          reservationMode: "request",
          currency: "EUR",
          timezone: "Europe/Paris",
          advanceNoticeMinutes: 0,
          minRentalMinutes: 0,
        },
      },
      { id: OTHER_STORE, userId: OWNER, name: "B store", slug: "ps-store-b" },
    ]);
    await db.insert(louezDb.storeMembers).values([
      { storeId: STORE, userId: OWNER, role: "owner" },
      { storeId: OTHER_STORE, userId: OWNER, role: "owner" },
    ]);
    await db.insert(louezDb.customers).values([
      {
        id: CUSTOMER,
        storeId: STORE,
        email: "ada@ps.test",
        firstName: "Ada",
        lastName: "Lovelace",
        phone: "+33600000000",
      },
      {
        id: OTHER_CUSTOMER,
        storeId: OTHER_STORE,
        email: "grace@ps.test",
        firstName: "Grace",
        lastName: "Hopper",
      },
    ]);

    const product = (id: string, name: string, extra: object = {}) => ({
      id,
      storeId: STORE,
      name,
      price: "10.00",
      pricingMode: "day" as const,
      quantity: 5,
      ...extra,
    });
    await db.insert(louezDb.products).values([
      product(BIKE, "Bike", {
        trackUnits: true,
        quantity: 2,
        bookingAttributeAxes: [{ key: "size", label: "Size", position: 0 }],
      }),
      product(HELMET, "Helmet"),
      product(BASKET, "Basket"),
      product(LOCK, "Lock"),
    ]);
    await db.insert(louezDb.productUnits).values({
      id: BIKE_UNIT,
      productId: BIKE,
      identifier: "SN-001",
      attributes: { size: "M" },
      combinationKey: "size:M",
    });
    await db.insert(louezDb.productAccessories).values([
      { productId: BIKE, accessoryId: HELMET, required: true, quantity: 1, displayOrder: 0 },
      { productId: BIKE, accessoryId: BASKET, required: false, quantity: 1, displayOrder: 1 },
      { productId: BIKE, accessoryId: LOCK, required: false, quantity: 1, displayOrder: 2 },
    ]);

    const definition = (id: string, key: string, label: string, extra: object) => ({
      id,
      storeId: STORE,
      key,
      label,
      type: "text" as const,
      section: "custom",
      ...extra,
    });
    await db.insert(louezDb.customerFieldDefinitions).values([
      definition(HEIGHT, "height", "Height", {
        type: "number",
        unit: "cm",
        scope: "item",
        collectMode: "required",
        targetMode: "products",
        position: 0,
      }),
      definition(ID_NUMBER, "id_number", "ID number", {
        scope: "item",
        isSensitive: true,
        targetMode: "products",
        position: 1,
      }),
      definition(SHOE, "shoe", "Shoe size", { position: 0 }),
      definition(PASSPORT, "passport", "Passport", { isSensitive: true, position: 1 }),
    ]);
    await db.insert(louezDb.customerFieldTargets).values([
      { storeId: STORE, definitionId: HEIGHT, targetType: "product", targetId: BIKE },
      { storeId: STORE, definitionId: ID_NUMBER, targetType: "product", targetId: BIKE },
    ]);
    await db.insert(louezDb.customerFieldValues).values([
      { storeId: STORE, customerId: CUSTOMER, definitionId: SHOE, value: "42" },
      { storeId: STORE, customerId: CUSTOMER, definitionId: PASSPORT, value: "P-000111" },
    ]);

    const amounts = { subtotalAmount: "40.00", depositAmount: "0.00", totalAmount: "40.00" };
    await db.insert(louezDb.reservations).values([
      {
        id: RESERVATION,
        storeId: STORE,
        customerId: CUSTOMER,
        number: "2030-0042",
        status: "confirmed",
        startDate: START,
        endDate: END,
        ...amounts,
        customerNotes: "Arriving by train",
        internalNotes: "Check the brakes",
        outboundMethod: "store",
        pickupLocationSnapshot: {
          type: "additional",
          name: "Harbour kiosk",
          address: "1 Quay",
          city: "Brest",
          postalCode: "29200",
          country: "FR",
        },
        returnMethod: "address",
        returnAddress: "2 River Road",
        returnCity: "Brest",
        returnPostalCode: "29200",
        returnCountry: "FR",
      },
      {
        id: OTHER_RESERVATION,
        storeId: OTHER_STORE,
        customerId: OTHER_CUSTOMER,
        number: "2030-0043",
        status: "confirmed",
        startDate: START,
        endDate: END,
        ...amounts,
      },
      {
        // Booked before the legs: only the legacy flag says it is delivered.
        id: LEGACY_RESERVATION,
        storeId: STORE,
        customerId: CUSTOMER,
        number: "2030-0045",
        status: "confirmed",
        startDate: START,
        endDate: END,
        ...amounts,
        outboundMethod: "store",
        returnMethod: "store",
        deliveryOption: "delivery",
        deliveryAddress: "7 Lighthouse Lane",
        deliveryCity: "Brest",
        deliveryPostalCode: "29200",
        deliveryCountry: "FR",
        pickupLocationSnapshot: {
          type: "additional",
          name: "Harbour kiosk",
          address: "1 Quay",
          city: "Brest",
          postalCode: "29200",
          country: "FR",
        },
      },
      {
        // Delivered and collected, the collection without an address of its own.
        id: COLLECTED_RESERVATION,
        storeId: STORE,
        customerId: CUSTOMER,
        number: "2030-0046",
        status: "confirmed",
        startDate: START,
        endDate: END,
        ...amounts,
        outboundMethod: "address",
        returnMethod: "address",
        deliveryAddress: "7 Lighthouse Lane",
        deliveryCity: "Brest",
        deliveryPostalCode: "29200",
        deliveryCountry: "FR",
      },
      {
        id: TEST_RESERVATION,
        storeId: STORE,
        customerId: CUSTOMER,
        number: "2030-0044",
        status: "pending",
        startDate: START,
        endDate: END,
        ...amounts,
        isTest: true,
      },
    ]);

    const line = (id: string, productId: string | null, name: string, extra: object = {}) => ({
      id,
      reservationId: RESERVATION,
      productId,
      quantity: 1,
      unitPrice: "10.00",
      depositPerUnit: "0.00",
      totalPrice: "10.00",
      productSnapshot: { name, description: null, images: [] },
      ...extra,
    });
    await db.insert(louezDb.reservationItems).values([
      line(BIKE_LINE, BIKE, "Bike", {
        quantity: 2,
        combinationKey: "size:M",
        selectedAttributes: { size: "M" },
        createdAt: new Date("2030-05-01T10:00:00Z"),
      }),
      line(HELMET_LINE, HELMET, "Helmet", { createdAt: new Date("2030-05-01T10:00:01Z") }),
      line(BASKET_LINE, BASKET, "Basket", { createdAt: new Date("2030-05-01T10:00:02Z") }),
      line(CUSTOM_LINE, null, "Trailer", {
        isCustomItem: true,
        createdAt: new Date("2030-05-01T10:00:03Z"),
      }),
    ]);
    await db.insert(louezDb.reservationItemUnits).values([
      {
        reservationItemId: BIKE_LINE,
        productUnitId: BIKE_UNIT,
        identifierSnapshot: "SN-001",
        assignedAt: new Date("2030-05-02T10:00:00Z"),
      },
      // A unit assigned, then deleted from the stock: its row keeps its identifier.
      {
        reservationItemId: BIKE_LINE,
        productUnitId: null,
        identifierSnapshot: "SN-OLD",
        assignedAt: new Date("2030-05-02T10:00:01Z"),
      },
    ]);
    await db.insert(louezDb.reservationItemDetails).values({
      storeId: STORE,
      reservationId: RESERVATION,
      reservationItemId: BIKE_LINE,
      unitIndex: 0,
      participantName: "Léa",
      values: { [HEIGHT]: "172", [ID_NUMBER]: "X-123" },
    });
  });

  after(async () => {
    await louezDb?.db.$client.end();
    await database?.drop();
  });

  // --- Callers --------------------------------------------------------------

  const session = (): BaseContext => ({
    headers: new Headers({ [SESSION_HEADER]: OWNER, cookie: `louez_active_store=${STORE}` }),
    transport: "rpc",
    ports,
    receipt: {},
  });

  type Permissions = Parameters<typeof apiKeys.createApiKey>[0]["permissions"];
  const noAccess: Permissions = {
    reservations: "none",
    products: "none",
    customers: "none",
    categories: "none",
    payments: "none",
    analytics: "none",
    settings: "none",
  };
  async function apiKey(granted: Partial<Permissions>): Promise<BaseContext> {
    const permissions: Permissions = { ...noAccess, ...granted };
    const created = await apiKeys.createApiKey({
      db: louezDb.db,
      storeId: STORE,
      userId: OWNER,
      name: "Preparation",
      permissions,
    });
    return {
      headers: new Headers({ authorization: `Bearer ${created.key}` }),
      transport: "openapi",
      ports,
      receipt: {},
    };
  }

  function sheet(id: string, context: BaseContext) {
    const client = orpc.createRouterClient(router, {
      context,
      path: ["dashboard", "reservations"],
    }) as RouterClient<typeof router>;
    return client.getPreparationSheet({ id });
  }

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

  // --- The sheet ------------------------------------------------------------

  test("assembles the lines, their units, accessories and details, the customer and the notes", async () => {
    const got = await sheet(RESERVATION, session());

    assert.deepEqual(got.reservation, {
      id: RESERVATION,
      number: "2030-0042",
      status: "confirmed",
      startDate: START,
      endDate: END,
      links: { dashboard: `${TEST_APP_URL}/dashboard/reservations/${RESERVATION}?store=${STORE}` },
    });
    assert.deepEqual(got.links, {
      dashboard: `${TEST_APP_URL}/dashboard/reservations/${RESERVATION}/preparation-sheet?store=${STORE}`,
    });
    assert.deepEqual(got.store, { name: "Harbour Rentals", timezone: "Europe/Paris" });
    assert.deepEqual(got.customer, {
      id: CUSTOMER,
      customerType: "individual",
      firstName: "Ada",
      lastName: "Lovelace",
      companyName: null,
      email: "ada@ps.test",
      phone: "+33600000000",
      links: { dashboard: `${TEST_APP_URL}/dashboard/customers/${CUSTOMER}?store=${STORE}` },
    });
    // The sensitive passport number never reaches the sheet.
    assert.deepEqual(got.customerFields, [
      { id: SHOE, label: "Shoe size", type: "text", format: null, unit: null, value: "42" },
    ]);
    assert.deepEqual(got.outbound, {
      method: "store",
      location: {
        name: "Harbour kiosk",
        address: "1 Quay",
        city: "Brest",
        postalCode: "29200",
        country: "FR",
      },
      address: null,
    });
    assert.deepEqual(got.return, {
      method: "address",
      location: null,
      address: { address: "2 River Road", city: "Brest", postalCode: "29200", country: "FR" },
    });
    assert.deepEqual(got.notes, { internal: "Check the brakes", customer: "Arriving by train" });

    assert.deepEqual(
      got.lines.map((line) => line.id),
      [BIKE_LINE, HELMET_LINE, BASKET_LINE, CUSTOM_LINE],
      "in booking order",
    );
    const [bike, helmet, basket, custom] = got.lines;
    assert.deepEqual(bike?.options, [{ key: "size", label: "Size", value: "M" }]);
    assert.equal(bike?.quantity, 2);
    // The deleted unit is named apart and never counts: one bike is still to assign.
    assert.equal(bike?.units?.missing, 1, "one of the two bikes is still to assign");
    assert.deepEqual(
      bike?.units?.assigned.map((unit) => [unit.productUnitId, unit.identifier]),
      [[BIKE_UNIT, "SN-001"]],
    );
    assert.deepEqual(
      bike?.units?.deleted.map((unit) => unit.identifier),
      ["SN-OLD"],
    );
    // The required helmet, and the basket the reservation books; not the lock it does not.
    assert.deepEqual(bike?.accessories, [
      { productId: HELMET, name: "Helmet", required: true, quantityPerUnit: 1, booked: 1 },
      { productId: BASKET, name: "Basket", required: false, quantityPerUnit: 1, booked: 1 },
    ]);
    // Léa's bike, and a second bike whose required height is still empty; the ID number,
    // sensitive, is never shown.
    assert.deepEqual(bike?.details, [
      {
        unitIndex: 0,
        participantName: "Léa",
        fields: [
          { id: HEIGHT, label: "Height", type: "number", format: null, unit: "cm", value: "172" },
        ],
        incomplete: false,
      },
      {
        unitIndex: 1,
        participantName: null,
        fields: [
          { id: HEIGHT, label: "Height", type: "number", format: null, unit: "cm", value: null },
        ],
        incomplete: true,
      },
    ]);
    assert.equal(helmet?.units, null, "a product counted by quantity has no units");
    assert.deepEqual(helmet?.details, []);
    assert.deepEqual(basket?.accessories, []);
    assert.deepEqual(custom, {
      id: CUSTOM_LINE,
      productId: null,
      name: "Trailer",
      isCustomItem: true,
      options: [],
      quantity: 1,
      units: null,
      accessories: [],
      details: [],
    });
    assert.deepEqual(got.missingAccessories, [
      {
        accessoryId: HELMET,
        accessoryName: "Helmet",
        products: [{ productId: BIKE, productName: "Bike" }],
        required: 2,
        booked: 1,
      },
    ]);
  });

  test("reads both legs as every page of the reservation does, and hides the address without customers read", async () => {
    const kiosk = {
      name: "Harbour kiosk",
      address: "1 Quay",
      city: "Brest",
      postalCode: "29200",
      country: "FR",
    };
    const lighthouse = {
      address: "7 Lighthouse Lane",
      city: "Brest",
      postalCode: "29200",
      country: "FR",
    };

    // A legacy delivery goes out to the customer; its return to the store goes back to
    // the pickup location, as it has none of its own.
    const legacy = await sheet(LEGACY_RESERVATION, session());
    assert.deepEqual(legacy.outbound, { method: "address", location: null, address: lighthouse });
    assert.deepEqual(legacy.return, { method: "store", location: kiosk, address: null });

    // A collection without its own address is collected where it was delivered.
    const collected = await sheet(COLLECTED_RESERVATION, session());
    assert.deepEqual(collected.return, { method: "address", location: null, address: lighthouse });

    const blind = await apiKey({ reservations: "read" });
    const hidden = await sheet(LEGACY_RESERVATION, blind);
    assert.deepEqual(hidden.outbound, { method: "address", location: null, address: null });
    assert.deepEqual(hidden.return, { method: "store", location: kiosk, address: null });
    assert.deepEqual((await sheet(COLLECTED_RESERVATION, blind)).return, {
      method: "address",
      location: null,
      address: null,
    });
  });

  test("leaves the customer's data out for a key that cannot read customers", async () => {
    const got = await sheet(RESERVATION, await apiKey({ reservations: "read", products: "read" }));

    assert.equal(got.customer, null);
    assert.deepEqual(got.customerFields, []);
    assert.deepEqual(got.notes, { internal: null, customer: null });
    assert.deepEqual(got.return, { method: "address", location: null, address: null });
    assert.equal(got.outbound.location?.name, "Harbour kiosk", "the store's own location stays");
    assert.ok(got.lines.every((line) => line.details.length === 0));
    // What the team prepares stays: the lines, their units and accessories.
    assert.equal(got.lines[0]?.units?.missing, 1);
    assert.equal(got.lines[0]?.accessories.length, 2);
    assert.equal(got.missingAccessories.length, 1);
  });

  test("a key that reads customers gets the same sheet as the dashboard, links included", async () => {
    const fromKey = await sheet(
      RESERVATION,
      await apiKey({ reservations: "read", customers: "read" }),
    );
    assert.deepEqual(fromKey, await sheet(RESERVATION, session()));
  });

  test("is refused to a key without reservations read", async () => {
    await rejects(
      sheet(RESERVATION, await apiKey({ customers: "read", products: "read" })),
      "PERMISSION_DENIED",
    );
  });

  test("is not found for another store's reservation, an unknown id, or a hidden test one", async () => {
    await rejects(sheet(OTHER_RESERVATION, session()), "RESERVATION_NOT_FOUND");
    await rejects(sheet("ps_res_unknown_00001", session()), "RESERVATION_NOT_FOUND");
    const key = await apiKey({ reservations: "read", customers: "read" });
    await rejects(sheet(OTHER_RESERVATION, key), "RESERVATION_NOT_FOUND");
    // The store's test reservation is the dashboard's alone.
    await rejects(sheet(TEST_RESERVATION, key), "RESERVATION_NOT_FOUND");
    assert.equal((await sheet(TEST_RESERVATION, session())).reservation.number, "2030-0044");
  });
});

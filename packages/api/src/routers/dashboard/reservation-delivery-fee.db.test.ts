import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { after, before, beforeEach, describe, mock, test } from "node:test";

import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";
import type { DeliverySettings, StoreSettings } from "@louez/types";

import type { RouterClient } from "@orpc/server";

import type { BaseContext } from "../../context";
import type { ApiEvent } from "../../platform/ports";

import { createMemoryStorage } from "../../platform/memory-storage";
import { createTestNewStores } from "../../platform/test-new-stores";
import { createTestUrls } from "../../platform/test-urls";

process.env.AUTH_SECRET ??= "reservation-delivery-fee-test-secret";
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
          return id ? { user: { id, email: `${id}@df.test` } } : null;
        },
      },
    },
  },
});

// A reservation's delivery fee set by hand, or given back to the store's
// rates, through `reservations.updateDeliveryFee` (MCP
// `reservations_update_delivery_fee`, `PATCH /reservations/{id}/delivery-fee`),
// on the database.

const OWNER = "df_owner_user_000001";
const STORE = "df_store_a_000000001";
const OTHER_STORE = "df_store_b_000000001";
const CUSTOMER = "df_customer_00000001";
const START = new Date("2030-06-01T09:00:00.000Z");
const END = new Date("2030-06-03T09:00:00.000Z");
const IN_KM = {
  enabled: true,
  mode: "optional",
  pricePerKm: 1.5,
  minimumFee: 0,
  maximumDistance: null,
  freeDeliveryThreshold: null,
} satisfies DeliverySettings;

describe("a reservation's delivery fee (database)", { skip: skipWithoutTestDatabase() }, () => {
  let database: TestDatabase;
  let louezDb: typeof import("@louez/db");
  let orpc: typeof import("@orpc/server");
  let orm: typeof import("drizzle-orm");
  let apiKeys: typeof import("../../services/api-keys");
  let service: typeof import("../../services/reservation-delivery-fee");
  let editTokens: typeof import("../../services/util.reservation-edit");
  let router: typeof import("./reservations").dashboardReservationsRouter;
  /** Runs once the change has read its reservation, before its totals are computed. */
  let beforePricing: (() => Promise<unknown>) | null = null;

  const events: ApiEvent[] = [];
  const dispatched: string[] = [];
  let emailConfigured = true;
  const never = async () => {
    throw new Error("a delivery fee never calls the insurer");
  };
  const ports = {
    planFeatures: async () => ({ apiAccess: true }),
    storage: createMemoryStorage(),
    urls: createTestUrls(),
    afterCommit: (event: ApiEvent) => void events.push(event),
    runReservationEffects: async () => {},
    insurance: { createContract: never, cancelContract: never },
    newStores: createTestNewStores(),
    dispatchEffects: (ids: readonly string[]) => void dispatched.push(...ids),
    emailConfigured: () => emailConfigured,
  };

  const baseSettings = {
    reservationMode: "request" as const,
    currency: "EUR",
    advanceNoticeMinutes: 0,
    delivery: IN_KM,
  } satisfies StoreSettings;
  const TTC = { enabled: true, defaultRate: 20, displayMode: "inclusive" as const };
  const HT = { enabled: true, defaultRate: 20, displayMode: "exclusive" as const };

  const setSettings = (extra: Partial<StoreSettings>) =>
    louezDb.db
      .update(louezDb.stores)
      .set({ settings: { ...baseSettings, ...extra } })
      .where(orm.eq(louezDb.stores.id, STORE));

  before(async () => {
    database = await createTestDatabase("api_reservation_delivery_fee");
    louezDb = await import("@louez/db");
    orpc = await import("@orpc/server");
    orm = await import("drizzle-orm");
    apiKeys = await import("../../services/api-keys");
    const pricing = await import("../../services/reservation-edit-pricing");
    const { priceReservationEdit } = pricing;
    mock.module("../../services/reservation-edit-pricing", {
      namedExports: {
        priceReservationEdit: async (...args: Parameters<typeof priceReservationEdit>) => {
          await beforePricing?.();
          return priceReservationEdit(...args);
        },
      },
    });
    service = await import("../../services/reservation-delivery-fee");
    editTokens = await import("../../services/util.reservation-edit");
    ({ dashboardReservationsRouter: router } = await import("./reservations"));

    await louezDb.db.insert(louezDb.users).values({ id: OWNER, email: "owner@df.test" });
    await louezDb.db.insert(louezDb.stores).values([
      { id: STORE, userId: OWNER, name: "A store", slug: "df-store-a", settings: baseSettings },
      { id: OTHER_STORE, userId: OWNER, name: "B", slug: "df-store-b", settings: baseSettings },
    ]);
    await louezDb.db.insert(louezDb.storeMembers).values([
      { storeId: STORE, userId: OWNER, role: "owner" },
      { storeId: OTHER_STORE, userId: OWNER, role: "owner" },
    ]);
    await louezDb.db.insert(louezDb.customers).values({
      id: CUSTOMER,
      storeId: STORE,
      email: "ada@df.test",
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
    emailConfigured = true;
    beforePricing = null;
    for (const table of [
      louezDb.apiEffects,
      louezDb.apiOperations,
      louezDb.apiConfirmations,
      louezDb.payments,
      louezDb.reservationActivity,
      louezDb.reservationItems,
      louezDb.reservations,
    ]) {
      await louezDb.db.delete(table);
    }
    await setSettings({});
    await louezDb.db
      .update(louezDb.customers)
      .set({ email: "ada@df.test" })
      .where(orm.eq(louezDb.customers.id, CUSTOMER));
  });

  // --- Callers ----------------------------------------------------------------

  const session = () => ({
    headers: new Headers({ [SESSION_HEADER]: OWNER, cookie: `louez_active_store=${STORE}` }),
    transport: "rpc" as const,
    ports,
    receipt: {},
  });
  type Permissions = Parameters<typeof apiKeys.createApiKey>[0]["permissions"];
  const EVERYTHING: Permissions = {
    reservations: "write",
    products: "read",
    customers: "read",
    categories: "read",
    payments: "read",
    analytics: "read",
    settings: "read",
  };
  /** A call of an API key whose confirmations are on, as a new one's are. */
  const agent = async (permissions: Permissions = EVERYTHING) => {
    const { key } = await apiKeys.createApiKey({
      db: louezDb.db,
      storeId: STORE,
      userId: OWNER,
      name: "Delivery agent",
      permissions,
    });
    return (extra: Record<string, string> = {}) => ({
      headers: new Headers({ authorization: `Bearer ${key}`, ...extra }),
      transport: "openapi" as const,
      ports,
      receipt: {},
    });
  };
  type Client = RouterClient<typeof router>;
  const client = (context: BaseContext) =>
    orpc.createRouterClient(router, { context, path: ["dashboard", "reservations"] }) as Client;
  const setFee = (
    id: string,
    amount: string | null,
    context: BaseContext = session(),
    extra: { notifyCustomer?: boolean } = {},
  ) => client(context).updateDeliveryFee({ id, amount, ...extra });

  const rejects = async (promise: Promise<unknown>, code: string) => {
    const caught = await promise.then(
      () => assert.fail(`expected ${code}, the call succeeded`),
      (error: unknown) => error,
    );
    const { data, code: httpCode } = caught as {
      code?: string;
      data?: { code?: string; i18nKey?: string; details?: Record<string, unknown> };
    };
    assert.equal(data?.code ?? httpCode, code, String(caught));
    return data;
  };

  // --- Fixtures ---------------------------------------------------------------

  let counter = 0;
  const nextId = (prefix: string) => `${prefix}_${String(++counter).padStart(12, "0")}`;
  type ReservationValues = typeof import("@louez/db").reservations.$inferInsert;
  type ItemValues = typeof import("@louez/db").reservationItems.$inferInsert;

  /** A booking of 100.00 in one line, delivered 20 km away for 30.00 by the store's rates. */
  const book = async (
    values: Partial<ReservationValues> = {},
    items: Array<Partial<ItemValues>> = [{}],
  ) => {
    const id = nextId("df_res");
    await louezDb.db.insert(louezDb.reservations).values({
      id,
      storeId: STORE,
      customerId: CUSTOMER,
      number: `DF-${id.slice(-5)}`,
      status: "confirmed",
      startDate: START,
      endDate: END,
      currency: "EUR",
      subtotalAmount: "100.00",
      depositAmount: "50.00",
      totalAmount: "130.00",
      deliveryFee: "30.00",
      outboundMethod: "address",
      deliveryOption: "delivery",
      deliveryAddress: "8 rue de Siam, Brest",
      deliveryLatitude: "48.3900000",
      deliveryLongitude: "-4.4800000",
      deliveryDistanceKm: "20.000",
      ...values,
    });
    for (const item of items) {
      await louezDb.db.insert(louezDb.reservationItems).values({
        id: nextId("df_itm"),
        reservationId: id,
        quantity: 1,
        unitPrice: "100.00",
        depositPerUnit: "50.00",
        totalPrice: "100.00",
        productSnapshot: { name: "Tent", description: null, images: [] },
        ...item,
      });
    }
    return id;
  };
  const read = async (id: string) => {
    const row = await louezDb.db.query.reservations.findFirst({
      where: orm.eq(louezDb.reservations.id, id),
      with: { items: { orderBy: (item, { asc }) => [asc(item.id)] }, activity: true },
    });
    assert.ok(row);
    return row;
  };
  /** The history's rows of a fee change, by the amount each led to. */
  const historyOf = async (id: string) => {
    const amountOf = (metadata: unknown) =>
      (metadata as { deliveryFee?: { updated: number } } | null)?.deliveryFee?.updated;
    return (await read(id)).activity
      .filter(({ metadata }) => amountOf(metadata) !== undefined)
      .sort((a, b) => Number(amountOf(a.metadata)) - Number(amountOf(b.metadata)));
  };
  const pay = (reservationId: string, amount: string) =>
    louezDb.db.insert(louezDb.payments).values({
      id: nextId("df_pay"),
      reservationId,
      amount,
      type: "rental",
      method: "cash",
      status: "completed",
      currency: "EUR",
    });

  // --- Tests ------------------------------------------------------------------

  test("set by hand: the fee and the totals move, nothing else does, and the history says it", async () => {
    const id = await book();
    const before = await read(id);
    const answer = await setFee(id, "12.50");

    assert.equal(answer.changed, true);
    assert.equal(answer.deliveryFee, "12.50");
    assert.equal(answer.deliveryFeeManual, true);
    assert.equal(answer.totalAmount, "112.50");
    assert.equal(answer.previousDeliveryFee, "30.00");
    assert.equal(answer.previousDeliveryFeeManual, false);
    assert.equal(answer.previousTotal, "130.00");
    assert.equal(answer.difference, "-17.50");
    assert.equal(answer.balanceDue, "112.50");
    assert.equal(answer.overpaid, "0.00");
    assert.equal(answer.customerMessage, null);
    assert.ok(answer.links.dashboard.includes(id));

    const { activity: _written, ...after } = await read(id);
    const { activity: _activity, ...rest } = before;
    assert.deepEqual(
      { ...after, updatedAt: null, contractValidatedAt: null },
      {
        ...rest,
        deliveryFee: "12.50",
        deliveryFeeManual: true,
        totalAmount: "112.50",
        taxDisplayMode: "inclusive",
        updatedAt: null,
        contractValidatedAt: null,
        items: rest.items.map((item) => ({ ...item, taxExempt: false })),
      },
    );
    const [event] = await historyOf(id);
    assert.equal(event?.activityType, "modified");
    assert.equal(event?.userId, OWNER);
    assert.deepEqual(event?.metadata, {
      actor: "store_user",
      deliveryFee: { previous: 30, updated: 12.5, backToAutomatic: false },
      difference: -17.5,
      currency: "EUR",
      notifyCustomer: false,
    });
    assert.deepEqual(
      events.map(({ type }) => type),
      ["reservation.deliveryFeeChanged"],
    );
  });

  test("offered, then given back to the rates the store has now, over the distances kept", async () => {
    const id = await book({ returnMethod: "address", returnDistanceKm: "8.000" });
    const offered = await setFee(id, "0.00");
    assert.equal(offered.deliveryFee, "0.00");
    assert.equal(offered.deliveryFeeManual, true);
    assert.equal(offered.totalAmount, "100.00");

    // 20 km and 8 km, 10 km offered on each, at 2.00: 20.00 and nothing.
    await setSettings({ delivery: { ...IN_KM, pricePerKm: 2, freeDistance: 10 } });
    const back = await setFee(id, null);
    assert.equal(back.deliveryFee, "20.00");
    assert.equal(back.deliveryFeeManual, false);
    assert.equal(back.previousDeliveryFeeManual, true);
    assert.equal(back.totalAmount, "120.00");
    assert.deepEqual(
      (await historyOf(id)).map(({ metadata }) => metadata?.deliveryFee),
      [
        { previous: 30, updated: 0, backToAutomatic: false },
        { previous: 0, updated: 20, backToAutomatic: true },
      ],
    );
  });

  test("the rates it goes back to: miles, the free delivery amount, delivery included or off", async () => {
    const { pricePerKm: _, ...terms } = IN_KM;
    for (const [name, delivery, fee] of [
      // 20 km are 12.43 miles, 6 of them offered: 6.43 × 2.00.
      ["miles", { ...terms, distanceUnit: "mi", pricePerMile: 2, freeDistance: 6 }, "12.86"],
      ["the free amount reached", { ...IN_KM, freeDeliveryThreshold: 100 }, "0.00"],
      ["the free amount not reached", { ...IN_KM, freeDeliveryThreshold: 100.01 }, "30.00"],
      ["free from 0", { ...IN_KM, freeDeliveryThreshold: 0 }, "0.00"],
      ["included", { ...IN_KM, mode: "included" }, "0.00"],
      ["no longer delivering", { ...IN_KM, enabled: false }, "0.00"],
    ] satisfies Array<[string, DeliverySettings, string]>) {
      const id = await book({
        deliveryFee: "7.00",
        deliveryFeeManual: true,
        totalAmount: "107.00",
      });
      await setSettings({ delivery });
      const back = await setFee(id, null);
      assert.equal(back.deliveryFee, fee, name);
      assert.equal(back.deliveryFeeManual, false, name);
      assert.equal(back.totalAmount, (100 + Number(fee)).toFixed(2), name);
      assert.equal(back.distanceUnit, name === "miles" ? "mi" : "km", name);
    }
  });

  test("an amount set by hand passes every rate: the free amount, the minimum, the offered distance", async () => {
    await setSettings({
      delivery: { ...IN_KM, freeDeliveryThreshold: 0, minimumFee: 50, freeDistance: 100 },
    });
    const id = await book();
    assert.equal((await setFee(id, "3.00")).deliveryFee, "3.00");
  });

  test("a fee already as asked: nothing is written, nothing is worked out again", async () => {
    const automatic = await book();
    // The rates changed since the booking: its fee stays until something changes it.
    await setSettings({ delivery: { ...IN_KM, pricePerKm: 9 } });
    const kept = await setFee(automatic, null);
    assert.equal(kept.changed, false);
    assert.equal(kept.deliveryFee, "30.00");
    assert.equal(kept.difference, "0.00");

    const manual = await book({ deliveryFeeManual: true });
    assert.equal((await setFee(manual, "30")).changed, false);
    for (const id of [automatic, manual]) assert.deepEqual((await read(id)).activity, []);
    assert.deepEqual(events, []);

    // The same amount on a fee the rates gave does change it: no calculation replaces it any more.
    const locked = await setFee(automatic, "30.00");
    assert.equal(locked.changed, true);
    assert.equal(locked.deliveryFeeManual, true);
    assert.equal(locked.difference, "0.00");
  });

  test("prices before tax: the fee takes the store's rate, each line and the insurance keep theirs", async () => {
    await setSettings({ tax: HT });
    // 100.00 at a recorded 5.5 %, an exempt insurance of 10.00, 30.00 delivered at 20 %.
    const id = await book(
      {
        subtotalAmount: "110.00",
        subtotalExclTax: "140.00",
        taxAmount: "11.50",
        taxRate: "20.00",
        taxDisplayMode: "exclusive",
        totalAmount: "151.50",
        tulipInsuranceOptIn: true,
        tulipInsuranceAmount: "10.00",
      },
      [
        {
          taxRate: "5.50",
          taxAmount: "5.50",
          priceExclTax: "100.00",
          totalExclTax: "100.00",
          taxExempt: false,
        },
        {
          isCustomItem: true,
          unitPrice: "10.00",
          totalPrice: "10.00",
          depositPerUnit: "0.00",
          taxExempt: true,
          totalExclTax: "10.00",
          taxAmount: "0.00",
          productSnapshot: { name: "Garantie casse/vol", description: null, images: [] },
        },
      ],
    );
    const answer = await setFee(id, "10.00");
    // 100 + 5.50, 10, 10 + 2.
    assert.equal(answer.totalAmount, "127.50");
    assert.equal(answer.subtotalAmount, "110.00");
    const row = await read(id);
    assert.equal(row.taxAmount, "7.50");
    assert.equal(row.subtotalExclTax, "120.00");
    assert.equal(row.tulipInsuranceAmount, "10.00");
    assert.equal(row.tulipInsuranceOptIn, true);
    assert.deepEqual(
      row.items.map((item) => [
        Number(item.totalPrice),
        item.taxRate === null ? null : Number(item.taxRate),
        Number(item.taxAmount),
        item.taxExempt,
      ]),
      [
        [100, 5.5, 5.5, false],
        [10, null, 0, true],
      ],
    );
  });

  test("prices with tax: the tax inside the fee follows it, the discount stays", async () => {
    await setSettings({ tax: TTC });
    const id = await book({ discountAmount: "20.00", totalAmount: "110.00" });
    const answer = await setFee(id, "0.00");
    assert.equal(answer.totalAmount, "80.00");
    assert.equal(answer.discountAmount, "20.00");
    // 80.00 with 20 % inside.
    assert.equal((await read(id)).taxAmount, "13.33");
  });

  test("a promo code's discount still leaves out the promoted line, and every line's tax stays", async () => {
    await setSettings({ tax: HT });
    // 80.00 after 20 % off, at 20 %; 50.00 at 5.5 %, the code's 10.00 its own.
    const id = await book(
      {
        promoCodeId: "promo_autumn",
        promoCodeSnapshot: { code: "AUTUMN", type: "fixed", value: 10 },
        subtotalAmount: "130.00",
        discountAmount: "10.00",
        subtotalExclTax: "150.00",
        taxAmount: "24.20",
        taxRate: "20.00",
        taxDisplayMode: "exclusive",
        totalAmount: "174.20",
      },
      [
        {
          unitPrice: "80.00",
          totalPrice: "80.00",
          taxRate: "20.00",
          taxAmount: "16.00",
          priceExclTax: "80.00",
          totalExclTax: "80.00",
          taxExempt: false,
          pricingBreakdown: {
            basePrice: 100,
            effectivePrice: 80,
            duration: 1,
            pricingMode: "day",
            pricingKind: "duration",
            discountPercent: 20,
            discountAmount: 20,
            tierApplied: null,
            taxRate: 20,
            taxAmount: 16,
            subtotalExclTax: 80,
            subtotalInclTax: 96,
            promotion: { percentage: 20, originalSubtotal: 100, discountAmount: 20 },
          },
        },
        {
          unitPrice: "50.00",
          totalPrice: "50.00",
          taxRate: "5.50",
          taxAmount: "2.20",
          priceExclTax: "50.00",
          totalExclTax: "40.00",
          taxExempt: false,
        },
      ],
    );
    const before = await read(id);
    const answer = await setFee(id, "10.00");
    // 80 + 16, 40 + 2.20, 10 + 2.
    assert.equal(answer.totalAmount, "150.20");
    const row = await read(id);
    assert.equal(row.taxAmount, "20.20");
    assert.deepEqual(row.items, before.items);

    // Given back to the rates, the booking's own total to the cent.
    assert.equal((await setFee(id, null)).totalAmount, "174.20");
    assert.equal((await read(id)).taxAmount, "24.20");
  });

  test("a store that charges no tax any more: the reservation keeps the tax it was booked with", async () => {
    for (const [name, mode, booked, offered, lowered] of [
      // 100 + 20, 10 + 2; then the line alone; then 5 + 1 of delivery.
      ["before tax", HT, "132.00", "120.00", "126.00"],
      ["with tax", TTC, "110.00", "100.00", "105.00"],
    ] as const) {
      const isBeforeTax = mode === HT;
      const line = isBeforeTax
        ? { taxAmount: "20.00", priceExclTax: "100.00", totalExclTax: "100.00" }
        : { taxAmount: "16.67", priceExclTax: "83.33", totalExclTax: "83.33" };
      const id = await book(
        {
          deliveryFee: "10.00",
          totalAmount: booked,
          subtotalExclTax: isBeforeTax ? "110.00" : "91.66",
          taxAmount: isBeforeTax ? "22.00" : "18.34",
          taxRate: "20.00",
          taxDisplayMode: mode.displayMode,
        },
        [{ taxRate: "20.00", taxExempt: false, ...line }],
      );
      const before = await read(id);
      await setSettings({ tax: { ...mode, enabled: false } });

      assert.equal((await setFee(id, "0.00")).totalAmount, offered, name);
      const free = await read(id);
      assert.deepEqual(free.items, before.items, `${name}: the line's tax columns stay`);
      assert.deepEqual(
        [Number(free.taxAmount), Number(free.taxRate), free.taxDisplayMode],
        [Number(line.taxAmount), 20, mode.displayMode],
        name,
      );
      assert.equal((await setFee(id, "5.00")).totalAmount, lowered, name);
    }

    // Booked with no tax, it takes none.
    const untaxed = await book();
    assert.equal((await setFee(untaxed, "0.00")).totalAmount, "100.00");
    assert.equal((await read(untaxed)).taxAmount, null);
  });

  test("a line the store named as the insurance is its own sale, insured or not", async () => {
    await setSettings({ tax: HT });
    const named = {
      isCustomItem: true,
      depositPerUnit: "0.00",
      productSnapshot: { name: "Garantie casse/vol", description: null, images: [] },
    };
    const typed = { ...named, unitPrice: "30.00", totalPrice: "30.00" };
    const premium = { ...named, unitPrice: "12.00", totalPrice: "12.00", taxExempt: true };
    for (const [name, values, items, subtotal, total] of [
      // 100 + 20, 30 + 6, 10 + 2.
      ["not insured, nothing recorded", {}, [{}, typed], "130.00", "168.00"],
      ["not insured", {}, [{}, { ...typed, taxExempt: false }], "130.00", "168.00"],
      // The premium besides: 12, outside the tax.
      [
        "insured",
        { tulipInsuranceOptIn: true, tulipInsuranceAmount: "12.00" },
        [{}, { ...typed, taxExempt: false }, premium],
        "142.00",
        "180.00",
      ],
    ] satisfies Array<
      [string, Partial<ReservationValues>, Array<Partial<ItemValues>>, string, string]
    >) {
      const id = await book(
        { tulipInsuranceOptIn: false, tulipInsuranceAmount: null, ...values },
        items,
      );
      const answer = await setFee(id, "10.00");
      assert.equal(answer.subtotalAmount, subtotal, name);
      assert.equal(answer.totalAmount, total, name);
      assert.deepEqual(
        (await read(id)).items.slice(1).map((item) => [Number(item.totalPrice), item.taxExempt]),
        [[30, false], ...(items.length === 3 ? [[12, true]] : [])],
        name,
      );
    }
  });

  test("the store's settings changing meanwhile: one reading of them prices and is written", async () => {
    const id = await book({ deliveryFee: "7.00", deliveryFeeManual: true, totalAmount: "107.00" });
    const { pricePerKm: _, ...terms } = IN_KM;
    beforePricing = () =>
      setSettings({
        tax: HT,
        delivery: { ...terms, distanceUnit: "mi", pricePerMile: 100 },
      });
    const back = await setFee(id, null);
    // 20 km at 1.50, with no tax: as the reservation was read.
    assert.deepEqual(
      [back.deliveryFee, back.distanceUnit, back.totalAmount],
      ["30.00", "km", "130.00"],
    );
  });

  test("what remains to pay, or was paid beyond the new total, is reported; open sessions of a lower total are closed", async () => {
    const id = await book();
    await pay(id, "110.00");
    await louezDb.db.insert(louezDb.payments).values({
      id: nextId("df_pay"),
      reservationId: id,
      amount: "20.00",
      type: "rental",
      method: "stripe",
      status: "pending",
      currency: "EUR",
      stripeCheckoutSessionId: "cs_test_open",
    });
    const raised = await setFee(id, "40.00");
    assert.equal(raised.balanceDue, "30.00");
    assert.equal(raised.overpaid, "0.00");
    assert.equal(raised.difference, "10.00");
    assert.deepEqual(dispatched, [], "a higher total closes nothing");

    const lowered = await setFee(id, "0.00");
    assert.equal(lowered.balanceDue, "0.00");
    assert.equal(lowered.overpaid, "10.00");
    const effects = await louezDb.db.select().from(louezDb.apiEffects);
    assert.deepEqual(
      dispatched,
      effects.map((effect) => effect.id),
    );
    assert.equal(effects.length, 1);
  });

  test("each reservation whose fee cannot be set says why, and nothing is written", async () => {
    const cases: Array<[string, Partial<ReservationValues>, string, string]> = [
      [
        "no leg to an address",
        { outboundMethod: "store", deliveryFee: "0.00", totalAmount: "100.00" },
        "RESERVATION_NOT_DELIVERED",
        "errors.deliveryFeeNotDelivered",
      ],
      ...(["completed", "cancelled", "rejected", "declined"] as const).map(
        (status): [string, Partial<ReservationValues>, string, string] => [
          status,
          { status },
          "RESERVATION_NOT_EDITABLE",
          "errors.deliveryFeeReservationClosed",
        ],
      ),
      [
        "archived",
        { status: "completed", archivedAt: new Date() },
        "RESERVATION_ARCHIVED",
        "errors.reservationArchived",
      ],
      [
        "booked on the marketplace",
        { source: "marketplace" },
        "RESERVATION_MARKETPLACE_PRICE",
        "errors.deliveryFeeMarketplace",
      ],
      [
        "sent by the marketplace",
        { salesChannel: "marketplace" },
        "RESERVATION_MARKETPLACE_PRICE",
        "errors.deliveryFeeMarketplace",
      ],
    ];
    for (const [name, values, code, i18nKey] of cases) {
      const id = await book(values);
      const before = await read(id);
      for (const amount of ["5.00", null]) {
        const refusal = await rejects(setFee(id, amount), code);
        assert.equal(refusal?.i18nKey, i18nKey, name);
      }
      assert.deepEqual(await read(id), before, name);
    }
    await rejects(setFee("df_res_nowhere", "5.00"), "RESERVATION_NOT_FOUND");
    const elsewhere = await book({ storeId: OTHER_STORE });
    await rejects(setFee(elsewhere, "5.00"), "RESERVATION_NOT_FOUND");
  });

  test("a leg booked with no distance kept is not given back to the rates for free", async () => {
    const id = await book({ deliveryDistanceKm: null, deliveryFeeManual: true });
    const refusal = await rejects(setFee(id, null), "DELIVERY_DISTANCE_UNKNOWN");
    assert.equal(refusal?.details?.leg, "outbound");
    assert.equal((await setFee(id, "9.00")).deliveryFee, "9.00", "an amount needs none");

    // Rates that ask nothing need none either.
    for (const delivery of [
      { ...IN_KM, enabled: false },
      { ...IN_KM, mode: "included" },
    ] satisfies DeliverySettings[]) {
      await setSettings({ delivery });
      const free = await book({ deliveryDistanceKm: null, deliveryFeeManual: true });
      const back = await setFee(free, null);
      assert.deepEqual([back.deliveryFee, back.totalAmount], ["0.00", "100.00"]);
    }
  });

  test("with no distance kept, rates free at any distance take the fee back; any other still needs one", async () => {
    const { pricePerKm: _, ...terms } = IN_KM;
    // The insurance is no part of the 100.00 the free amount compares.
    const insured = {
      tulipInsuranceOptIn: true,
      tulipInsuranceAmount: "10.00",
      subtotalAmount: "110.00",
      totalAmount: "140.00",
    };
    const premium = {
      isCustomItem: true,
      unitPrice: "10.00",
      totalPrice: "10.00",
      depositPerUnit: "0.00",
      taxExempt: true,
      productSnapshot: { name: "Garantie casse/vol", description: null, images: [] },
    };
    for (const [name, delivery, isFree] of [
      ["no price and no minimum", { ...IN_KM, pricePerKm: 0 }, true],
      ["no price per mile and no minimum", { ...terms, distanceUnit: "mi", pricePerMile: 0 }, true],
      ["the free amount reached", { ...IN_KM, freeDeliveryThreshold: 100 }, true],
      ["free from 0", { ...IN_KM, minimumFee: 15, freeDeliveryThreshold: 0 }, true],
      ["the free amount missed by a cent", { ...IN_KM, freeDeliveryThreshold: 100.01 }, false],
      ["no price, a minimum per trip", { ...IN_KM, pricePerKm: 0, minimumFee: 15 }, false],
      ["a first distance offered", { ...IN_KM, freeDistance: 50 }, false],
      ["the smallest price", { ...IN_KM, pricePerKm: 0.0001 }, false],
    ] satisfies Array<[string, DeliverySettings, boolean]>) {
      await setSettings({ delivery });
      const id = await book({ deliveryDistanceKm: null, deliveryFeeManual: true, ...insured }, [
        {},
        premium,
      ]);
      if (!isFree) {
        await rejects(setFee(id, null), "DELIVERY_DISTANCE_UNKNOWN");
        assert.equal((await read(id)).deliveryFeeManual, true, name);
        continue;
      }
      const back = await setFee(id, null);
      assert.deepEqual(
        [back.changed, back.deliveryFee, back.deliveryFeeManual, back.totalAmount],
        [true, "0.00", false, "110.00"],
        name,
      );
    }
  });

  test("an amount is a plain decimal its currency can hold", async () => {
    const id = await book();
    for (const amount of ["-1", "1.234", "1,50", "abc", "", "1000000.01"]) {
      await rejects(setFee(id, amount), "BAD_REQUEST");
    }
    const yen = await book({ currency: "JPY", totalAmount: "130.00" });
    await rejects(setFee(yen, "10.50"), "DELIVERY_FEE_INVALID");
    assert.equal((await setFee(yen, "10.00")).totalAmount, "110.00");
  });

  test("an agent confirms it with a preview, bound to the reservation as it stood", async () => {
    const id = await book();
    const as = await agent();
    const refusal = await rejects(
      setFee(id, "0.00", as(), { notifyCustomer: true }),
      "CONFIRMATION_REQUIRED",
    );
    assert.ok(refusal?.details);
    const { confirmationToken, preview } = refusal.details as {
      confirmationToken: string;
      preview: { summary: string; details: Record<string, unknown> };
    };
    assert.match(preview.summary, /delivery fee .* for Ada Lovelace from 30\.00 to 0\.00 EUR/);
    assert.match(preview.summary, /130\.00 to 100\.00 EUR/);
    assert.match(preview.summary, /Ada Lovelace \(ada@df\.test\) gets the "booking modified"/);
    assert.equal((await read(id)).deliveryFee, "30.00", "nothing is written before");

    // The reservation changed since: the token no longer stands.
    await louezDb.db
      .update(louezDb.reservations)
      .set({ totalAmount: "131.00" })
      .where(orm.eq(louezDb.reservations.id, id));
    await rejects(
      setFee(id, "0.00", as({ "louez-confirmation": confirmationToken }), { notifyCustomer: true }),
      "CONFIRMATION_INVALID",
    );

    const again = await rejects(setFee(id, "0.00", as()), "CONFIRMATION_REQUIRED");
    const token = String(again?.details?.confirmationToken);
    const done = await setFee(id, "0.00", as({ "louez-confirmation": token }));
    assert.equal(done.deliveryFee, "0.00");
    const [event] = await historyOf(id);
    assert.equal(event?.metadata?.actor, "api");
  });

  test("a key that cannot read customers sees none in the preview; one that cannot write is refused", async () => {
    const id = await book();
    const blind = await agent({ ...EVERYTHING, customers: "none" });
    const refusal = await rejects(
      setFee(id, "0.00", blind(), { notifyCustomer: true }),
      "CONFIRMATION_REQUIRED",
    );
    assert.doesNotMatch(JSON.stringify(refusal), /Ada|ada@df\.test/);
    const reader = await agent({ ...EVERYTHING, reservations: "read" });
    await rejects(setFee(id, "0.00", reader()), "PERMISSION_DENIED");
  });

  test("the customer is told only when asked, and never of a promise that cannot go", async () => {
    const id = await book();
    await setFee(id, "10.00");
    assert.equal((await louezDb.db.select().from(louezDb.apiEffects)).length, 0);

    const told = await setFee(id, "20.00", session(), { notifyCustomer: true });
    assert.deepEqual(told.customerMessage, { channel: "email", to: "ada@df.test" });
    const [effect] = await louezDb.db.select().from(louezDb.apiEffects);
    assert.equal(effect?.type, "reservation.modifiedEmail");
    assert.deepEqual(dispatched, [effect?.id]);

    emailConfigured = false;
    await rejects(
      setFee(id, "30.00", session(), { notifyCustomer: true }),
      "RESERVATION_CUSTOMER_UNREACHABLE",
    );
    assert.equal((await read(id)).deliveryFee, "20.00");
  });

  test("the list and the detail say what is paid for delivery, and who set it", async () => {
    const automatic = await book();
    const manual = await book({ deliveryFeeManual: true });
    const { items } = await client(session()).list({});
    const byId = new Map(items.map((item) => [item.id, item]));
    for (const [id, isManual] of [
      [automatic, false],
      [manual, true],
    ] as const) {
      assert.equal(byId.get(id)?.deliveryFee, "30.00");
      assert.equal(byId.get(id)?.deliveryFeeManual, isManual);
      const detail = await client(session()).get({ id });
      assert.equal(detail.deliveryFee, "30.00");
      assert.equal(detail.deliveryFeeManual, isManual);
    }
  });

  test("a dashboard's form changes the reservation it loaded, at the total it showed, or nothing", async () => {
    const id = await book();
    const loaded = await read(id);
    const caller = {
      storeId: STORE,
      userId: OWNER,
      transport: "rpc" as const,
      customers: true,
      store: { id: STORE, name: "A store", slug: "df-store-a", ownerUserId: OWNER },
      ports,
    };
    const change = (expected: { editToken?: string; total?: number }) =>
      service.changeReservationDeliveryFee(
        caller,
        { id, amount: 5, notifyCustomer: false },
        { view: async () => null, expected },
      );
    const editToken = editTokens.reservationEditToken(loaded, loaded.items);
    await rejects(change({ editToken: "another" }), "RESERVATION_CHANGED");
    await rejects(change({ editToken, total: 105.01 }), "RESERVATION_CHANGED");
    assert.equal((await read(id)).deliveryFee, "30.00");
    assert.equal((await change({ editToken, total: 105 })).total, 105);
    // Set by hand since: the token of the first read no longer stands.
    await rejects(change({ editToken }), "RESERVATION_CHANGED");
  });
});

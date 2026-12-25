import assert from "node:assert/strict";
import { after, before, beforeEach, describe, test } from "node:test";

import { and, eq } from "drizzle-orm";

import { deliveryFeeHistorySchema } from "@louez/api/contracts/reservation-delivery-fee";
import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";
import type { DeliverySettings, StoreSettings } from "@louez/types";

import { STORE_KEY } from "./actions-test-stubs";
import {
  previewEditTotals,
  storedPreviewLines,
} from "./[id]/edit/hooks/use-edit-reservation-pricing";

// The delivery fee the store sets by hand, in the creation (a reservation or a
// quote) and the edit: it comes before every rate, stays whatever changes, and
// goes with the last leg to an address.

const STORE = "store_manual_fee";
const CUSTOMER = "customer_manual_fee";
const DAY = 86_400_000;
const START = new Date("2031-06-10T09:00:00.000Z");
const day = (days: number) => new Date(START.getTime() + days * DAY);
const STORE_POSITION = { latitude: 47.2125, longitude: -1.5592 };
/** Due north of the store, this many kilometres away as the crow flies. */
const north = (km: number) => ({
  method: "address" as const,
  address: `${km} km north`,
  city: "",
  postalCode: "",
  country: "FR",
  latitude: STORE_POSITION.latitude + (km / 6371) * (180 / Math.PI),
  longitude: STORE_POSITION.longitude,
});
const atStore = { method: "store" as const, locationId: null };
const DELIVERY = {
  enabled: true,
  mode: "optional",
  pricePerKm: 2,
  minimumFee: 0,
  maximumDistance: 50,
  freeDeliveryThreshold: null,
} satisfies DeliverySettings;

describe("a delivery fee set by hand (database)", { skip: skipWithoutTestDatabase() }, () => {
  let database: TestDatabase;
  let louezDb: typeof import("@louez/db");
  let actions: typeof import("./actions");
  let customerStatus: typeof import("@louez/api/services/customer-reservation-status");
  let productId = "";

  const useSettings = async (extra: Partial<StoreSettings> = {}) => {
    const settings: StoreSettings = {
      reservationMode: "request",
      advanceNoticeMinutes: 0,
      currency: "EUR",
      delivery: DELIVERY,
      ...extra,
    };
    await louezDb.db.update(louezDb.stores).set({ settings }).where(eq(louezDb.stores.id, STORE));
    Reflect.set(globalThis, STORE_KEY, { ...Reflect.get(globalThis, STORE_KEY), settings });
  };

  before(async () => {
    // Distances are measured as the crow flies: no routing service is asked.
    delete process.env.GOOGLE_PLACES_API_KEY;
    database = await createTestDatabase("manual_delivery_fee");
    louezDb = await import("@louez/db");
    actions = await import("./actions");
    await import("@louez/mcp/testing/cjs-named-exports");
    customerStatus = await import("@louez/api/services/customer-reservation-status");
    const store = {
      id: STORE,
      userId: "owner_manual_fee",
      name: "Manual fee",
      slug: "manual-fee",
      latitude: STORE_POSITION.latitude.toFixed(7),
      longitude: STORE_POSITION.longitude.toFixed(7),
    };
    await louezDb.db.insert(louezDb.stores).values(store);
    Reflect.set(globalThis, STORE_KEY, {
      ...store,
      userId: "",
      address: null,
      stripeAccountId: null,
    });
    await louezDb.db.insert(louezDb.customers).values({
      id: CUSTOMER,
      storeId: STORE,
      email: "renter@example.test",
      firstName: "Renter",
      lastName: "Test",
    });
    productId = "prd_manual_fee_000001";
    await louezDb.db.insert(louezDb.products).values({
      id: productId,
      storeId: STORE,
      name: "Bike",
      price: "10.00",
      pricingMode: "day",
      quantity: 1000,
    });
  });

  beforeEach(() => useSettings());

  after(async () => {
    Reflect.deleteProperty(globalThis, STORE_KEY);
    await louezDb?.db.$client.end();
    await database?.drop();
  });

  type Creation = Parameters<typeof actions.createManualReservation>[0];
  type Edit = Parameters<typeof actions.updateReservation>[1];

  /** Five bikes over two days, 100.00, delivered 10 km away: 20.00 by the rates. */
  const create = (extra: Partial<Creation> = {}) =>
    actions.createManualReservation({
      customerId: CUSTOMER,
      startDate: START,
      endDate: day(2),
      items: [{ productId, quantity: 5 }],
      delivery: { outbound: north(10), return: atStore },
      sendConfirmationEmail: false,
      ...extra,
    });
  const created = async (extra?: Partial<Creation>) => {
    const result = await create(extra);
    assert.equal(result.error, undefined, JSON.stringify(result));
    assert.ok(result.reservationId);
    return result.reservationId;
  };
  const read = async (id: string) => {
    const row = await louezDb.db.query.reservations.findFirst({
      where: eq(louezDb.reservations.id, id),
      with: { items: true },
    });
    assert.ok(row);
    return row;
  };
  const moneyOf = async (id: string) => {
    const row = await read(id);
    return {
      fee: Number(row.deliveryFee),
      isManual: row.deliveryFeeManual,
      total: Number(row.totalAmount),
    };
  };
  const edit = async (id: string, change: Edit) => {
    const result = await actions.updateReservation(id, change);
    assert.equal(result.error, undefined, JSON.stringify(result));
    return result;
  };
  /** What the history keeps of each change of the fee, by the amount it led to. */
  const feeHistory = async (id: string) => {
    const rows = await louezDb.db
      .select({ metadata: louezDb.reservationActivity.metadata })
      .from(louezDb.reservationActivity)
      .where(
        and(
          eq(louezDb.reservationActivity.reservationId, id),
          eq(louezDb.reservationActivity.activityType, "modified"),
        ),
      );
    return rows
      .flatMap(({ metadata }) => {
        const kept = deliveryFeeHistorySchema.safeParse(metadata?.deliveryFee);
        return kept.success ? [kept.data] : [];
      })
      .sort((a, b) => a.updated - b.updated);
  };

  test("a creation keeps the amount set for it, whatever the rates, and says it was set by hand", async () => {
    assert.deepEqual(await moneyOf(await created()), { fee: 20, isManual: false, total: 120 });
    for (const [manualDeliveryFee, delivery] of [
      [0, DELIVERY],
      [12.5, DELIVERY],
      // Offered by the rates in every way.
      [35, { ...DELIVERY, freeDeliveryThreshold: 0, freeDistance: 50 }],
      [35, { ...DELIVERY, mode: "included" }],
    ] satisfies Array<[number, DeliverySettings]>) {
      await useSettings({ delivery });
      const id = await created({
        delivery: { outbound: north(10), return: north(10) },
        manualDeliveryFee,
        expectedTotal: 100 + manualDeliveryFee,
      });
      assert.deepEqual(await moneyOf(id), {
        fee: manualDeliveryFee,
        isManual: true,
        total: 100 + manualDeliveryFee,
      });
    }
  });

  test("a creation picked up and returned at the store has no fee to set", async () => {
    const id = await created({
      delivery: { outbound: atStore, return: atStore },
      manualDeliveryFee: 40,
    });
    assert.deepEqual(await moneyOf(id), { fee: 0, isManual: false, total: 100 });
  });

  test("an amount set by hand passes neither the maximum distance nor its acceptance", async () => {
    const far = { outbound: north(80), return: atStore };
    assert.equal(
      (await create({ delivery: far, manualDeliveryFee: 10 })).error,
      "errors.deliveryTooFar",
    );
    // Accepted, the rates over the real distance, or the amount set.
    const accepted = { ...far, beyondRangeAccepted: true };
    assert.deepEqual(await moneyOf(await created({ delivery: accepted })), {
      fee: 160,
      isManual: false,
      total: 260,
    });
    assert.deepEqual(await moneyOf(await created({ delivery: accepted, manualDeliveryFee: 90 })), {
      fee: 90,
      isManual: true,
      total: 190,
    });
  });

  test("an amount is held to the minor unit of the reservation's currency", async () => {
    await useSettings({ currency: "JPY" });
    assert.deepEqual(await moneyOf(await created({ manualDeliveryFee: 12.4 })), {
      fee: 12,
      isManual: true,
      total: 112,
    });
  });

  test("a quote accepted keeps the amount the store set", async () => {
    const id = await created({ sendAsQuote: true, manualDeliveryFee: 0 });
    assert.equal((await read(id)).status, "quote");
    // The rates changed while the customer was reading.
    await useSettings({ delivery: { ...DELIVERY, pricePerKm: 9 } });
    const accepted = await customerStatus.changeCustomerReservationStatus(
      { storeId: STORE, customerId: CUSTOMER, runReservationEffects: async () => {} },
      { action: "accept_quote", reservationId: id },
    );
    assert.equal(accepted.ok, true, JSON.stringify(accepted));
    assert.equal((await read(id)).status, "confirmed");
    assert.deepEqual(await moneyOf(id), { fee: 0, isManual: true, total: 100 });
  });

  test("the amount stays through the dates, the lines, the address and another leg", async () => {
    const id = await created({ manualDeliveryFee: 12.5 });
    const legs = { outbound: north(10), return: atStore };
    await edit(id, { startDate: START, endDate: day(3), delivery: legs });
    assert.deepEqual(await moneyOf(id), { fee: 12.5, isManual: true, total: 162.5 });

    const [item] = (await read(id)).items;
    assert.ok(item);
    const line = {
      id: item.id,
      productId,
      quantity: 2,
      unitPrice: 10,
      depositPerUnit: 0,
      productSnapshot: { name: "Bike" },
    };
    await edit(id, { items: [line], delivery: legs });
    assert.deepEqual(await moneyOf(id), { fee: 12.5, isManual: true, total: 72.5 });

    await edit(id, { delivery: { outbound: north(40), return: north(30) } });
    assert.deepEqual(await moneyOf(id), { fee: 12.5, isManual: true, total: 72.5 });
    const row = await read(id);
    assert.equal(Number(row.deliveryDistanceKm), 40);
    assert.equal(Number(row.returnDistanceKm), 30);
    // No delivery section in the form: it stays too.
    await edit(id, { startDate: START, endDate: day(2) });
    assert.deepEqual(await moneyOf(id), { fee: 12.5, isManual: true, total: 52.5 });
    assert.deepEqual(await feeHistory(id), [], "nothing moved the fee");
  });

  test("the distance limits still hold on a leg the edit moves", async () => {
    const id = await created({ manualDeliveryFee: 5 });
    const before = await read(id);
    const refused = await actions.updateReservation(id, {
      delivery: { outbound: north(80), return: atStore },
      manualDeliveryFee: 5,
    });
    assert.equal(refused.error, "errors.deliveryTooFar");
    assert.deepEqual(await read(id), before);
  });

  test("with no leg to an address left, the amount is lifted and nothing is paid", async () => {
    const id = await created({ manualDeliveryFee: 12.5 });
    await edit(id, { delivery: { outbound: atStore, return: atStore } });
    assert.deepEqual(await moneyOf(id), { fee: 0, isManual: false, total: 100 });
    assert.deepEqual(await feeHistory(id), [
      { previous: 12.5, updated: 0, backToAutomatic: false },
    ]);
    // Delivered again, the rates price it.
    await edit(id, { delivery: { outbound: north(10), return: atStore } });
    assert.deepEqual(await moneyOf(id), { fee: 20, isManual: false, total: 120 });
  });

  test("set, or left to the rates, in the same edit as the dates and the address", async () => {
    const id = await created();
    const delivery = { outbound: north(20), return: atStore };
    await edit(id, {
      startDate: START,
      endDate: day(3),
      delivery,
      manualDeliveryFee: 7,
      expectedTotal: 157,
    });
    assert.deepEqual(await moneyOf(id), { fee: 7, isManual: true, total: 157 });

    await useSettings({ delivery: { ...DELIVERY, freeDistance: 5 } });
    await edit(id, { startDate: START, endDate: day(2), delivery, manualDeliveryFee: null });
    // 20 km, 5 of them offered, at 2.00.
    assert.deepEqual(await moneyOf(id), { fee: 30, isManual: false, total: 130 });
    assert.deepEqual(await feeHistory(id), [
      { previous: 20, updated: 7, backToAutomatic: false },
      { previous: 7, updated: 30, backToAutomatic: true },
    ]);
  });

  test("the fee alone: every line stays as stored, and what the form showed is what is written", async () => {
    const id = await created();
    // Its product costs twice as much since: no line is priced again.
    await louezDb.db
      .update(louezDb.products)
      .set({ price: "20.00" })
      .where(eq(louezDb.products.id, productId));
    try {
      const { items: before } = await read(id);
      const legs = { outbound: north(10), return: atStore };
      const result = await edit(id, {
        startDate: START,
        endDate: day(2),
        delivery: legs,
        manualDeliveryFee: 0,
        expectedTotal: 100,
      });
      assert.equal(result.difference, -20);
      assert.equal(result.newTotal, 100);
      assert.deepEqual(await moneyOf(id), { fee: 0, isManual: true, total: 100 });
      const { items: after } = await read(id);
      assert.deepEqual(
        after.map(({ totalPrice, unitPrice, quantity }) => [totalPrice, unitPrice, quantity]),
        before.map(({ totalPrice, unitPrice, quantity }) => [totalPrice, unitPrice, quantity]),
      );
      assert.deepEqual(await feeHistory(id), [
        { previous: 20, updated: 0, backToAutomatic: false },
      ]);

      // The rates changed since the form read them: another total than it showed.
      await useSettings({ delivery: { ...DELIVERY, pricePerKm: 3 } });
      const stale = await actions.updateReservation(id, {
        delivery: legs,
        manualDeliveryFee: null,
        expectedTotal: 120,
      });
      assert.equal(stale.error, "errors.reservationChangedMeanwhile");
      await edit(id, { delivery: legs, manualDeliveryFee: null, expectedTotal: 130 });
      assert.deepEqual(await moneyOf(id), { fee: 30, isManual: false, total: 130 });
    } finally {
      await louezDb.db
        .update(louezDb.products)
        .set({ price: "10.00" })
        .where(eq(louezDb.products.id, productId));
    }
  });

  test("the total the form showed is the one written, or nothing is", async () => {
    const HT = (defaultRate: number) => ({
      enabled: true,
      defaultRate,
      displayMode: "exclusive" as const,
    });
    await useSettings({ tax: HT(20) });
    const id = await created({
      customItems: [
        {
          name: "Repair",
          description: "",
          unitPrice: 30,
          deposit: 0,
          quantity: 1,
          pricingMode: "day",
          pricingKind: "fixed",
        },
      ],
    });
    const legs = { outbound: north(10), return: atStore };
    /** The total the form shows for this fee, its page loaded with this rate. */
    const shownFor = async (fee: number, rate: number) => {
      const { items } = await read(id);
      return previewEditTotals({
        items: storedPreviewLines(items.map((item) => ({ ...item, product: null }))),
        insuranceAmount: 0,
        discountAmount: 0,
        deliveryFee: fee,
        deposit: 0,
        storeTax: HT(rate),
        recordedTaxDisplayMode: "exclusive",
        recordedTaxRate: 20,
        isPromoCodeDiscount: false,
      }).total;
    };

    // The rate changed since the booking: every line keeps the one it recorded.
    await useSettings({ tax: HT(10) });
    const shown = await shownFor(5, 10);
    // 130 + 26, 5 + 0.50.
    assert.equal(shown, 161.5);
    await edit(id, { delivery: legs, manualDeliveryFee: 5, expectedTotal: shown });
    assert.deepEqual(await moneyOf(id), { fee: 5, isManual: true, total: 161.5 });

    // It changes again while the form is open: another total than it showed.
    for (const [manualDeliveryFee, fee] of [
      [8, 8],
      [null, 20],
    ] as const) {
      const stale = await shownFor(fee, 10);
      await useSettings({ tax: HT(5.5) });
      const refused = await actions.updateReservation(id, {
        delivery: legs,
        manualDeliveryFee,
        expectedTotal: stale,
      });
      assert.equal(refused.error, "errors.reservationChangedMeanwhile", `${manualDeliveryFee}`);
      assert.deepEqual(await moneyOf(id), { fee: 5, isManual: true, total: 161.5 });
      await useSettings({ tax: HT(10) });
    }
  });

  test("the discount the store typed stays whole on a promoted line: created, set at the same fee, offered", async () => {
    const tax = { enabled: true, defaultRate: 20, displayMode: "exclusive" as const };
    await useSettings({ tax });
    const promoted = "prd_manual_fee_promo1";
    await louezDb.db.insert(louezDb.products).values({
      id: promoted,
      storeId: STORE,
      name: "Tandem",
      price: "50.00",
      pricingMode: "day",
      quantity: 10,
      promotion: { percentage: 20, startsOn: null, endsOn: null },
    });
    // Two days at 50.00, 20 % off: 80.00, less the store's 15.00; 5 km delivered for 10.00.
    const id = await created({
      items: [{ productId: promoted, quantity: 1 }],
      discountAmount: 15,
      delivery: { outbound: north(5), return: atStore },
    });
    const figures = async () => {
      const { subtotalExclTax, taxAmount, totalAmount } = await read(id);
      return [subtotalExclTax, taxAmount, totalAmount].map(Number);
    };
    assert.deepEqual(await figures(), [75, 15, 90]);

    /** The total the form shows for this fee, from what the reservation stores. */
    const shownFor = async (deliveryFee: number) => {
      const row = await read(id);
      return previewEditTotals({
        items: storedPreviewLines(row.items.map((item) => ({ ...item, product: null }))),
        insuranceAmount: 0,
        discountAmount: Number(row.discountAmount),
        isPromoCodeDiscount: false,
        deliveryFee,
        deposit: 0,
        storeTax: tax,
        recordedTaxDisplayMode: row.taxDisplayMode,
        recordedTaxRate: Number(row.taxRate),
      }).total;
    };
    const delivery = { outbound: north(5), return: atStore };
    await edit(id, { delivery, manualDeliveryFee: 10, expectedTotal: await shownFor(10) });
    assert.deepEqual(await figures(), [75, 15, 90], "the same fee moves nothing");
    await edit(id, { delivery, manualDeliveryFee: 0, expectedTotal: await shownFor(0) });
    assert.deepEqual(
      await figures(),
      [65, 13, 78],
      "offered, it takes its 10.00 and their tax off",
    );

    // With something else changed too, the same discount: three days, 120.00.
    await edit(id, { startDate: START, endDate: day(3), delivery });
    assert.deepEqual(await figures(), [105, 21, 126]);
  });

  test("a store that delivers no more: the fee of a reservation still delivered changes, alone or with its lines", async () => {
    const id = await created();
    await useSettings({ delivery: { ...DELIVERY, enabled: false } });
    // Its form shows no leg to choose, and sends none.
    await edit(id, { manualDeliveryFee: 12, expectedTotal: 112 });
    assert.deepEqual(await moneyOf(id), { fee: 12, isManual: true, total: 112 });

    const [item] = (await read(id)).items;
    assert.ok(item);
    const line = (quantity: number) => ({
      id: item.id,
      productId,
      quantity,
      unitPrice: 10,
      depositPerUnit: 0,
      productSnapshot: { name: "Bike" },
    });
    await edit(id, { items: [line(2)], manualDeliveryFee: null, expectedTotal: 40 });
    assert.deepEqual(await moneyOf(id), { fee: 0, isManual: false, total: 40 });

    // It delivers again meanwhile: its rates price the route the reservation keeps.
    await edit(id, { manualDeliveryFee: 3 });
    await useSettings();
    await edit(id, { items: [line(4)], manualDeliveryFee: null, expectedTotal: 100 });
    assert.deepEqual(await moneyOf(id), { fee: 20, isManual: false, total: 100 });
    const { outboundMethod, deliveryAddress } = await read(id);
    assert.deepEqual([outboundMethod, deliveryAddress], ["address", "10 km north"]);

    // A leg no distance was kept for is never priced for free.
    await louezDb.db
      .update(louezDb.reservations)
      .set({ deliveryDistanceKm: null, deliveryFeeManual: true })
      .where(eq(louezDb.reservations.id, id));
    const unmeasured = await actions.updateReservation(id, {
      items: [line(5)],
      manualDeliveryFee: null,
    });
    assert.equal(unmeasured.error, "errors.deliveryAddressNotChosen");
    // The store delivers no more: it asks nothing, whatever the distance.
    await useSettings({ delivery: { ...DELIVERY, enabled: false } });
    await edit(id, { items: [line(5)], manualDeliveryFee: null, expectedTotal: 100 });
    assert.deepEqual(await moneyOf(id), { fee: 0, isManual: false, total: 100 });
  });

  test("no distance kept: rates free at any distance take the fee back, alone or with the lines", async () => {
    const id = await created();
    const [item] = (await read(id)).items;
    assert.ok(item);
    const line = (quantity: number) => ({
      id: item.id,
      productId,
      quantity,
      unitPrice: 10,
      depositPerUnit: 0,
      productSnapshot: { name: "Bike" },
    });
    const setByHand = () =>
      louezDb.db
        .update(louezDb.reservations)
        .set({ deliveryDistanceKm: null, deliveryFee: "12.00", deliveryFeeManual: true })
        .where(eq(louezDb.reservations.id, id));

    for (const delivery of [
      { ...DELIVERY, pricePerKm: 0 },
      { ...DELIVERY, freeDeliveryThreshold: 80 },
    ] satisfies DeliverySettings[]) {
      await useSettings({ delivery });
      await setByHand();
      await edit(id, { manualDeliveryFee: null });
      assert.equal((await moneyOf(id)).isManual, false);
      // Two days at 10.00: the lines as the edit leaves them reach the 80.00.
      await setByHand();
      await edit(id, { items: [line(4)], manualDeliveryFee: null, expectedTotal: 80 });
      assert.deepEqual(await moneyOf(id), { fee: 0, isManual: false, total: 80 });
      await edit(id, { items: [line(5)] });
    }

    // They fall below it in the same edit: the route has to be known.
    await setByHand();
    const below = await actions.updateReservation(id, {
      items: [line(3)],
      manualDeliveryFee: null,
    });
    assert.equal(below.error, "errors.deliveryAddressNotChosen");
    assert.equal((await moneyOf(id)).isManual, true);
  });

  test("a marketplace booking keeps the price it was booked at, alone or with its dates", async () => {
    const id = await created();
    await louezDb.db
      .update(louezDb.reservations)
      .set({ salesChannel: "marketplace" })
      .where(eq(louezDb.reservations.id, id));
    const before = await read(id);
    for (const change of [{}, { startDate: START, endDate: day(3) }]) {
      const refused = await actions.updateReservation(id, { ...change, manualDeliveryFee: 0 });
      assert.equal(refused.error, "errors.deliveryFeeMarketplace");
    }
    assert.deepEqual(await read(id), before);
  });
});

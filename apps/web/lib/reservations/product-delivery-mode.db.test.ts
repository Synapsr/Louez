import assert from "node:assert/strict";
import * as nodeModule from "node:module";
import { after, before, describe, test } from "node:test";

import { eq } from "drizzle-orm";

import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";
import type { DeliverySettings, ProductDeliveryMode } from "@louez/types";

import { calculateTotalDeliveryFee } from "@/lib/utils/geo";

// The checkout reads each product's delivery mode from the database, whatever
// the client sends: products to pick up and products to deliver never share a
// booking, and a pickup-only product is picked up in a store that delivers
// every booking, while the store lets its products set their own mode.

// The checkout modules import Next.js-only guards and the file storage SDK.
// Plain Node is already a server, and these tests store no file.
Reflect.get(
  nodeModule,
  "registerHooks",
)({
  resolve(
    specifier: string,
    context: unknown,
    next: (specifier: string, context: unknown) => unknown,
  ) {
    return specifier === "server-only" || specifier === "@/lib/storage/files"
      ? { url: "node:module", shortCircuit: true }
      : next(specifier, context);
  },
});

const STORE = "store_delivery_modes";
const START = new Date("2030-06-01T09:00:00Z");
const END = new Date("2030-06-03T09:00:00Z");
const DELIVERY: DeliverySettings = {
  enabled: true,
  perProductDeliveryModeEnabled: true,
  mode: "required",
  pricePerKm: 1.5,
  minimumFee: 10,
  maximumDistance: null,
  freeDeliveryThreshold: null,
};

describe(
  "each product's delivery mode at checkout (database)",
  {
    skip: skipWithoutTestDatabase(),
  },
  () => {
    let database: TestDatabase;
    let louezDb: typeof import("@louez/db");
    let creation: typeof import("./create-reservation");
    let counter = 0;

    before(async () => {
      database = await createTestDatabase("product_delivery_mode");
      louezDb = await import("@louez/db");
      creation = await import("./create-reservation");

      await louezDb.db.insert(louezDb.stores).values({
        id: STORE,
        userId: "owner",
        name: "Delivery modes",
        slug: "product-delivery-modes",
        latitude: "47.2120000",
        longitude: "-1.6500000",
        settings: {
          reservationMode: "request",
          currency: "EUR",
          advanceNoticeMinutes: 0,
          pendingBlocksAvailability: false,
          delivery: DELIVERY,
        },
      });
    });

    after(async () => {
      await louezDb?.db.$client.end();
      await database?.drop();
    });

    const nextId = (prefix: string) => `${prefix}_${++counter}`;

    const product = async (name: string, deliveryMode: ProductDeliveryMode) => {
      const id = nextId("prd");
      await louezDb.db.insert(louezDb.products).values({
        id,
        storeId: STORE,
        name,
        price: "10.00",
        pricingMode: "day",
        quantity: 5,
        deliveryMode,
      });
      return id;
    };

    const reservationsOfStore = () =>
      louezDb.db
        .select({
          id: louezDb.reservations.id,
          deliveryOption: louezDb.reservations.deliveryOption,
        })
        .from(louezDb.reservations)
        .where(eq(louezDb.reservations.storeId, STORE));

    /** A web checkout of these products, picked up and returned at the store. */
    const checkout = (productIds: string[]) =>
      creation.createReservation({
        source: "online",
        storeId: STORE,
        customer: { email: `ada${++counter}@modes.test`, firstName: "Ada", lastName: "Lovelace" },
        items: productIds.map((productId) => ({
          productId,
          quantity: 1,
          startDate: START.toISOString(),
          endDate: END.toISOString(),
          unitPrice: 10,
          depositPerUnit: 0,
        })),
        delivery: { outbound: { method: "store" }, return: { method: "store" } },
        subtotalAmount: 20 * productIds.length,
        depositAmount: 0,
        totalAmount: 20 * productIds.length,
      });

    test("a pickup-only product is picked up in a store that delivers every booking", async () => {
      const trailer = await product("Trailer", "pickup_only");
      const result = await checkout([trailer]);
      assert.equal(result.ok, true, JSON.stringify(result));
      if (!result.ok) return;
      const [row] = (await reservationsOfStore()).filter((r) => r.id === result.reservationId);
      assert.equal(row?.deliveryOption, "pickup");
    });

    test("the store's own products are still delivered, and a mix with a pickup-only one is refused", async () => {
      const before = (await reservationsOfStore()).length;
      const tent = await product("Tent", "inherit");
      const refused = await checkout([tent]);
      assert.equal(!refused.ok && refused.error, "errors.deliveryRequired");

      const trailer = await product("Trailer", "pickup_only");
      const mixed = await checkout([trailer, tent]);
      assert.ok(!mixed.ok);
      assert.equal(mixed.error, "errors.deliveryModeConflict");
      assert.deepEqual(mixed.params, { pickupOnly: "Trailer", deliveryOnly: "Tent" });
      assert.deepEqual(mixed.details, {
        code: "delivery_mode_conflict",
        pickupOnlyProductIds: [trailer],
        deliveryOnlyProductIds: [tent],
      });
      assert.equal((await reservationsOfStore()).length, before, "nothing written");
    });

    test("a product delivered only is never picked up, whatever the store", async () => {
      const stage = await product("Stage", "delivery_only");
      await louezDb.db
        .update(louezDb.stores)
        .set({
          settings: {
            reservationMode: "request",
            currency: "EUR",
            advanceNoticeMinutes: 0,
            pendingBlocksAvailability: false,
            delivery: { ...DELIVERY, mode: "optional" },
          },
        })
        .where(eq(louezDb.stores.id, STORE));
      const atStore = await checkout([stage]);
      assert.ok(!atStore.ok);
      assert.equal(atStore.error, "errors.deliveryRequiredForProducts");
      assert.deepEqual(atStore.params, { products: "Stage" });

      await louezDb.db
        .update(louezDb.stores)
        .set({ latitude: null, longitude: null })
        .where(eq(louezDb.stores.id, STORE));
      const undeliverable = await checkout([stage]);
      assert.ok(!undeliverable.ok);
      assert.equal(undeliverable.error, "errors.deliveryUnavailableForProducts");
    });
    test("the legs are checked again under the locks against the store's row as it is then", async () => {
      const stage = await product("Stage", "delivery_only");
      const chairs = await product("Chairs", "optional");
      const atAddress = {
        outbound: { method: "address" as const },
        return: { method: "address" as const },
      };
      const NANTES = { latitude: "47.2120000", longitude: "-1.6500000" };
      const setStore = (delivery: DeliverySettings, place = NANTES) =>
        louezDb.db
          .update(louezDb.stores)
          .set({
            ...place,
            settings: {
              reservationMode: "request",
              currency: "EUR",
              advanceNoticeMinutes: 0,
              pendingBlocksAvailability: false,
              delivery,
            },
          })
          .where(eq(louezDb.stores.id, STORE));
      const onDemand: DeliverySettings = { ...DELIVERY, mode: "optional", maximumDistance: 30 };
      // Both legs measured 20 km from the store, priced before the locks.
      const resolved = {
        hasAnyDelivery: true,
        origin: { latitude: 47.212, longitude: -1.65 },
        outboundDistanceKm: 20,
        returnDistanceKm: 20,
        distanceUnit: "km" as const,
        fee: calculateTotalDeliveryFee(20, 20, onDemand, 500).totalFee,
      };
      const recheck = (
        products: Array<{ id: string; name: string; deliveryMode: ProductDeliveryMode }>,
        eligibleSubtotal = 500,
      ) =>
        louezDb.db.transaction((tx) =>
          creation.recheckDeliveryUnderLocks(tx, {
            storeId: STORE,
            products,
            delivery: atAddress,
            resolved,
            subtotal: 500,
            eligibleSubtotal,
          }),
        );
      const delivered = { id: stage, name: "Stage", deliveryMode: "delivery_only" as const };
      const errorOf = async (...args: Parameters<typeof recheck>) => {
        const result = await recheck(...args);
        return result.ok ? null : { error: result.error, params: result.params };
      };

      await setStore(onDemand);
      assert.deepEqual(await recheck([delivered]), { ok: true });

      // The store turned its delivery off after the checkout was priced: the
      // stage follows it, picked up only.
      await setStore({ ...onDemand, enabled: false });
      assert.equal((await errorOf([delivered]))?.error, "errors.deliveryNotEnabled");

      // Its minimum order, read then too, applies to a delivery the customer chooses.
      await setStore({ ...onDemand, minimumOrderAmountForDelivery: 100 });
      assert.equal(
        (await errorOf([{ id: chairs, name: "Chairs", deliveryMode: "optional" }], 50))?.error,
        "errors.deliveryMinimumOrderAmountNotMet",
      );
      assert.deepEqual(await recheck([delivered], 50), { ok: true });

      // Its radius narrowed below the 20 km measured.
      await setStore({ ...onDemand, maximumDistance: 5 });
      assert.deepEqual(await errorOf([delivered]), {
        error: "errors.deliveryTooFar",
        params: { maxDistance: 5, unit: "km" },
      });

      // The store moved: the routes were measured from elsewhere.
      await setStore(onDemand, { latitude: "47.3000000", longitude: "-1.6500000" });
      assert.deepEqual(await errorOf([delivered]), {
        error: "errors.deliveryTermsChanged",
        params: undefined,
      });

      // Its tariff changed: the fee priced before the locks is no longer its own.
      await setStore({ ...onDemand, pricePerKm: onDemand.pricePerKm + 1 });
      assert.deepEqual(await errorOf([delivered]), {
        error: "errors.deliveryTermsChanged",
        params: undefined,
      });
    });

    test("products allowed their own mode or not, as the store's row reads under the locks", async () => {
      const trailer = await product("Trailer", "pickup_only");
      const atStore = {
        outbound: { method: "store" as const },
        return: { method: "store" as const },
      };
      const pickedUp = {
        hasAnyDelivery: false,
        origin: null,
        outboundDistanceKm: null,
        returnDistanceKm: null,
        distanceUnit: "km" as const,
        fee: 0,
      };
      const setDelivery = (delivery: DeliverySettings) =>
        louezDb.db
          .update(louezDb.stores)
          .set({
            latitude: "47.2120000",
            longitude: "-1.6500000",
            settings: {
              reservationMode: "request",
              currency: "EUR",
              advanceNoticeMinutes: 0,
              pendingBlocksAvailability: false,
              delivery,
            },
          })
          .where(eq(louezDb.stores.id, STORE));
      const recheck = () =>
        louezDb.db.transaction((tx) =>
          creation.recheckDeliveryUnderLocks(tx, {
            storeId: STORE,
            products: [{ id: trailer, name: "Trailer", deliveryMode: "pickup_only" }],
            delivery: atStore,
            resolved: pickedUp,
            subtotal: 20,
            eligibleSubtotal: 20,
          }),
        );

      // Priced as a pickup in a store that delivers every booking.
      await setDelivery(DELIVERY);
      assert.deepEqual(await recheck(), { ok: true });

      // The store stopped letting its products set their own mode since: the
      // trailer is delivered as its own products are.
      await setDelivery({ ...DELIVERY, perProductDeliveryModeEnabled: false });
      const refused = await recheck();
      assert.equal(!refused.ok && refused.error, "errors.deliveryRequired");

      // Allowed again, the mode the trailer kept applies as it was.
      await setDelivery(DELIVERY);
      assert.deepEqual(await recheck(), { ok: true });
    });

    test("a checkout of products not allowed their own mode is the store's own", async () => {
      const store = (delivery: DeliverySettings) =>
        louezDb.db
          .update(louezDb.stores)
          .set({
            latitude: "47.2120000",
            longitude: "-1.6500000",
            settings: {
              reservationMode: "request",
              currency: "EUR",
              advanceNoticeMinutes: 0,
              pendingBlocksAvailability: false,
              delivery,
            },
          })
          .where(eq(louezDb.stores.id, STORE));
      const trailer = await product("Trailer", "pickup_only");
      const stage = await product("Stage", "delivery_only");

      // Delivering every booking: the trailer is not picked up.
      await store({ ...DELIVERY, perProductDeliveryModeEnabled: false });
      const delivered = await checkout([trailer]);
      assert.equal(!delivered.ok && delivered.error, "errors.deliveryRequired");

      // Delivering on demand: both picked up together, nothing in conflict.
      await store({ ...DELIVERY, mode: "optional", perProductDeliveryModeEnabled: false });
      const together = await checkout([trailer, stage]);
      assert.equal(together.ok, true, JSON.stringify(together));

      // Not delivering: the stage kept delivered only is picked up.
      await store({ ...DELIVERY, enabled: false });
      const off = await checkout([stage]);
      assert.equal(off.ok, true, JSON.stringify(off));
    });
  },
);

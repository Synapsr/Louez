import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";

import { count, eq } from "drizzle-orm";

import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";
import type { DeliverySettings } from "@louez/types";
import { calculateTotalDeliveryFee, distanceInUnit } from "@louez/utils";

import { STORE_KEY } from "./actions-test-stubs";

// The delivery legs of a reservation the store edits. The edit saves no
// address leg without its place, changed or not: such a leg has no distance,
// and any save would price it at zero. It is refused before anything is
// written, and goes through once the address is chosen or the leg goes back
// to the store. Legs that all have their place are priced as they always
// were: from the route to each, the store's tariff and the rental's amount.
// A reservation created by hand holds the same rule on both legs.

const STORE = "store_edit_legs";
const CUSTOMER = "customer_edit_legs";
const DAY = 86_400_000;
const START = new Date("2031-06-10T09:00:00.000Z");
const TWO_DAYS = new Date(START.getTime() + 2 * DAY);
const THREE_DAYS = new Date(START.getTime() + 3 * DAY);
const STORE_POSITION = { latitude: 47.2125, longitude: -1.5592 };
/** Free from 125.00 of rental: two days of five bikes (100.00) pay, three (150.00) do not. */
const DELIVERY = {
  enabled: true,
  perProductDeliveryModeEnabled: true,
  mode: "optional",
  pricePerKm: 1.5,
  minimumFee: 0,
  maximumDistance: 100,
  freeDeliveryThreshold: 125,
} as const;

interface Place {
  address: string;
  latitude: number;
  longitude: number;
}
/** Places chosen from the suggestions, a few kilometres from the store. */
const CARQUEFOU: Place = {
  address: "24 Rue du Moulin, 44470 Carquefou",
  latitude: 47.2969,
  longitude: -1.4901,
};
const REZE: Place = {
  address: "3 Rue Jean Jaurès, 44400 Rezé",
  latitude: 47.1833,
  longitude: -1.55,
};
/** A hundred kilometres away: past a maximum of ten miles. */
const RENNES: Place = {
  address: "Place de la Mairie, 35000 Rennes",
  latitude: 48.1173,
  longitude: -1.6778,
};

/** 16,104 metres north of the store: 10.01 miles, 16.10 km once rounded to the hundredth. */
const JUST_PAST_TEN_MILES: Place = {
  address: "La Lande, 44390 Nort-sur-Erdre",
  latitude: STORE_POSITION.latitude + (16.104 / 6371) * (180 / Math.PI),
  longitude: STORE_POSITION.longitude,
};
/** On the Greenwich meridian or the equator: one coordinate is 0, far past any maximum here. */
const ON_THE_MERIDIAN: Place = { address: "Villers-sur-Mer", latitude: 47.2125, longitude: 0 };
const ON_THE_EQUATOR: Place = { address: "Null Island", latitude: 0, longitude: -1.5592 };

/** A leg as a reservation stores it: at the store, or at an address with or without its place. */
type StoredLeg =
  | { method: "store" }
  | { method: "address"; address: string; latitude: number | null; longitude: number | null };

describe("the delivery legs of an edit (database)", { skip: skipWithoutTestDatabase() }, () => {
  let database: TestDatabase;
  let louezDb: typeof import("@louez/db");
  let actions: typeof import("./actions");
  let services: typeof import("@louez/api/services");
  let counter = 0;
  const nextId = (prefix: string) => `${prefix}_${++counter}`;
  let productId = "";

  before(async () => {
    // Distances are measured as the crow flies: no routing service is asked.
    delete process.env.GOOGLE_PLACES_API_KEY;
    database = await createTestDatabase("edit_delivery");
    louezDb = await import("@louez/db");
    actions = await import("./actions");
    await import("@louez/mcp/testing/cjs-named-exports");
    services = await import("@louez/api/services");

    const settings = { currency: "eur", delivery: DELIVERY };
    const position = {
      latitude: STORE_POSITION.latitude.toFixed(7),
      longitude: STORE_POSITION.longitude.toFixed(7),
    };
    await louezDb.db.insert(louezDb.stores).values({
      id: STORE,
      userId: "owner_edit_legs",
      name: "Edit delivery",
      slug: "edit-delivery",
      ...position,
      settings: settings as never,
    });
    Reflect.set(globalThis, STORE_KEY, {
      id: STORE,
      userId: "",
      name: "Edit delivery",
      slug: "edit-delivery",
      address: null,
      ...position,
      settings,
      stripeAccountId: null,
    });
    await louezDb.db.insert(louezDb.customers).values({
      id: CUSTOMER,
      storeId: STORE,
      email: "renter@example.test",
      firstName: "Renter",
      lastName: "Test",
    });
    productId = nextId("prd");
    await louezDb.db.insert(louezDb.products).values({
      id: productId,
      storeId: STORE,
      name: "Bike",
      price: "10.00",
      pricingMode: "day",
      // Enough for every rental of the suite at once: only the delivery is under test.
      quantity: 1000,
    });
  });

  after(async () => {
    Reflect.deleteProperty(globalThis, STORE_KEY);
    await louezDb?.db.$client.end();
    await database?.drop();
  });

  /** A confirmed rental of five bikes at 10.00 a day, with its legs and the fee they were given. */
  async function reservation({
    outbound,
    back = { method: "store" },
    end = TWO_DAYS,
    deliveryFee,
    country = null,
  }: {
    outbound: StoredLeg;
    back?: StoredLeg;
    end?: Date;
    deliveryFee: number;
    /** The country stored with each address leg: none on rows written before it was kept. */
    country?: string | null;
  }) {
    const id = nextId("res");
    const itemId = nextId("itm");
    const days = Math.round((end.getTime() - START.getTime()) / DAY);
    const subtotal = 5 * 10 * days;
    const coordinate = (value: number | null) => (value === null ? null : value.toFixed(7));
    await louezDb.db.insert(louezDb.reservations).values({
      id,
      storeId: STORE,
      customerId: CUSTOMER,
      number: id,
      status: "confirmed",
      startDate: START,
      endDate: end,
      subtotalAmount: subtotal.toFixed(2),
      depositAmount: "0.00",
      totalAmount: (subtotal + deliveryFee).toFixed(2),
      deliveryFee: deliveryFee.toFixed(2),
      discountAmount: "0.00",
      source: "manual",
      deliveryOption:
        outbound.method === "address" || back.method === "address" ? "delivery" : "pickup",
      outboundMethod: outbound.method,
      ...(outbound.method === "address"
        ? {
            deliveryAddress: outbound.address,
            deliveryCountry: country,
            deliveryLatitude: coordinate(outbound.latitude),
            deliveryLongitude: coordinate(outbound.longitude),
          }
        : {}),
      returnMethod: back.method,
      ...(back.method === "address"
        ? {
            returnAddress: back.address,
            returnCountry: country,
            returnLatitude: coordinate(back.latitude),
            returnLongitude: coordinate(back.longitude),
          }
        : {}),
    });
    await louezDb.db.insert(louezDb.reservationItems).values({
      id: itemId,
      reservationId: id,
      productId,
      quantity: 5,
      unitPrice: "10.00",
      depositPerUnit: "0.00",
      totalPrice: subtotal.toFixed(2),
      productSnapshot: { name: "Bike", description: null, images: [] },
    });
    return { id, itemId };
  }

  /** A leg as the edit form sends it: what it holds, a country of "FR" where the row has none. */
  const sent = (leg: StoredLeg) =>
    leg.method === "store"
      ? { method: "store" as const, locationId: null }
      : {
          method: "address" as const,
          address: leg.address,
          city: "",
          postalCode: "",
          country: "FR",
          latitude: leg.latitude ?? undefined,
          longitude: leg.longitude ?? undefined,
        };
  const atStore: StoredLeg = { method: "store" };
  const at = (place: Place): StoredLeg => ({ method: "address", ...place });
  const typed = (address: string): StoredLeg => ({
    method: "address",
    address,
    latitude: null,
    longitude: null,
  });

  /** What the edit may write about the window, the money and the legs. */
  async function rowOf(reservationId: string) {
    const r = louezDb.reservations;
    const [row] = await louezDb.db
      .select({
        endDate: r.endDate,
        subtotalAmount: r.subtotalAmount,
        totalAmount: r.totalAmount,
        deliveryFee: r.deliveryFee,
        outboundMethod: r.outboundMethod,
        deliveryAddress: r.deliveryAddress,
        deliveryLatitude: r.deliveryLatitude,
        deliveryLongitude: r.deliveryLongitude,
        deliveryDistanceKm: r.deliveryDistanceKm,
        deliveryDistanceUnit: r.deliveryDistanceUnit,
        returnMethod: r.returnMethod,
        returnAddress: r.returnAddress,
        returnLatitude: r.returnLatitude,
        returnLongitude: r.returnLongitude,
        returnDistanceKm: r.returnDistanceKm,
        updatedAt: r.updatedAt,
      })
      .from(r)
      .where(eq(r.id, reservationId));
    const i = louezDb.reservationItems;
    const items = await louezDb.db
      .select({ quantity: i.quantity, totalPrice: i.totalPrice })
      .from(i)
      .where(eq(i.reservationId, reservationId));
    return { row, items };
  }

  /** The fee the store's tariff gives these legs for this rental, measured as the edit measures them. */
  async function tariff(legs: Array<Place | null>, rental: number) {
    const [outbound, back] = await Promise.all(
      legs.map(async (place) =>
        place
          ? (
              await services.getRouteDistance({
                originLatitude: STORE_POSITION.latitude,
                originLongitude: STORE_POSITION.longitude,
                destinationLatitude: place.latitude,
                destinationLongitude: place.longitude,
              })
            ).distanceKm
          : null,
      ),
    );
    return calculateTotalDeliveryFee(outbound ?? null, back ?? null, DELIVERY, rental).totalFee;
  }

  test("a delivery address typed over a priced one, with no place chosen, is refused and nothing is written", async () => {
    const booking = await reservation({ outbound: at(CARQUEFOU), deliveryFee: 16 });
    const before = await rowOf(booking.id);

    const result = await actions.updateReservation(booking.id, {
      delivery: { outbound: sent(typed("8 quai de la douane nantes")), return: sent(atStore) },
    });

    assert.equal(result.error, "errors.deliveryAddressNotChosen");
    assert.deepEqual(await rowOf(booking.id), before);
  });

  test("a collection address the edit adds without a place chosen is refused and nothing is written", async () => {
    const booking = await reservation({ outbound: at(CARQUEFOU), deliveryFee: 16 });
    const before = await rowOf(booking.id);

    const result = await actions.updateReservation(booking.id, {
      delivery: { outbound: sent(at(CARQUEFOU)), return: sent(typed("12 rue de Siam")) },
    });

    assert.equal(result.error, "errors.returnAddressNotChosen");
    assert.deepEqual(await rowOf(booking.id), before);
  });

  for (const [edit, change] of [
    ["the dates", { startDate: START, endDate: THREE_DAYS }],
    ["a quantity", { items: "quantity" }],
  ] as const) {
    test(`a stored delivery address without its place refuses an edit of ${edit}, and nothing is written`, async () => {
      const legacy = typed("Le Moulin, route de Nantes");
      const booking = await reservation({ outbound: legacy, deliveryFee: 18 });
      const before = await rowOf(booking.id);

      const result = await actions.updateReservation(booking.id, {
        ...("items" in change
          ? {
              items: [
                {
                  id: booking.itemId,
                  productId,
                  quantity: 6,
                  unitPrice: 10,
                  depositPerUnit: 0,
                  productSnapshot: { name: "Bike" },
                },
              ],
            }
          : change),
        delivery: { outbound: sent(legacy), return: sent(atStore) },
      });

      assert.equal(result.error, "errors.deliveryAddressNotChosen");
      assert.deepEqual(await rowOf(booking.id), before);
    });
  }

  test("the same edit of the dates goes through once the address is chosen, priced from it", async () => {
    const booking = await reservation({ outbound: typed("Le Moulin"), deliveryFee: 18 });

    const result = await actions.updateReservation(booking.id, {
      startDate: START,
      endDate: TWO_DAYS,
      delivery: { outbound: sent(at(CARQUEFOU)), return: sent(atStore) },
    });

    assert.equal(result.error, undefined);
    const { row } = await rowOf(booking.id);
    assert.equal(Number(row?.deliveryLatitude), CARQUEFOU.latitude);
    assert.equal(Number(row?.deliveryFee), await tariff([CARQUEFOU, null], 100));
    assert.ok(Number(row?.deliveryFee) > 0);
    assert.equal(Number(row?.totalAmount), 100 + Number(row?.deliveryFee));
  });

  describe("in a store that counts in miles", () => {
    const { pricePerKm: _, ...terms } = DELIVERY;
    const IN_MILES: DeliverySettings = {
      ...terms,
      distanceUnit: "mi",
      pricePerMile: 3,
      maximumDistance: 10,
      freeDeliveryThreshold: null,
    };
    let saved: { delivery: unknown };
    /** The store's settings, on its row and in the session the action reads. */
    const save = async (settings: { delivery: unknown }) => {
      const session = Reflect.get(globalThis, STORE_KEY) as { settings: { delivery: unknown } };
      session.settings = settings;
      await saveRow(settings);
    };
    /** The row alone, as another member changes it while the action runs on what it read. */
    const saveRow = (settings: { delivery: unknown }) =>
      louezDb.db
        .update(louezDb.stores)
        .set({ settings: settings as never })
        .where(eq(louezDb.stores.id, STORE));
    /** What the action does when the row holds `delivery` by the time it locks it. */
    const whileRowHolds = async <T>(delivery: DeliverySettings, action: () => Promise<T>) => {
      await saveRow({ ...saved, delivery });
      try {
        return await action();
      } finally {
        await saveRow({ ...saved, delivery: IN_MILES });
      }
    };
    before(async () => {
      ({ settings: saved } = Reflect.get(globalThis, STORE_KEY) as { settings: typeof saved });
      await save({ ...saved, delivery: IN_MILES });
    });
    after(() => save(saved));

    /** The leg to Carquefou, priced from the miles its stored distance reads as. */
    const assertPricedInMiles = async (reservationId: string) => {
      const { row } = await rowOf(reservationId);
      assert.equal(row?.deliveryDistanceUnit, "mi");
      const miles = distanceInUnit(Number(row?.deliveryDistanceKm), "mi");
      assert.ok(miles > 0);
      assert.equal(row?.deliveryFee, (miles * 3).toFixed(2));
    };

    test("an edited delivery is priced in miles, and the reservation keeps that unit", async () => {
      const booking = await reservation({ outbound: at(CARQUEFOU), deliveryFee: 16 });
      assert.equal((await rowOf(booking.id)).row?.deliveryDistanceUnit, "km");
      const result = await actions.updateReservation(booking.id, {
        startDate: START,
        endDate: THREE_DAYS,
        delivery: { outbound: sent(at(CARQUEFOU)), return: sent(atStore) },
      });
      assert.equal(result.error, undefined);
      await assertPricedInMiles(booking.id);
    });

    test("an edit that changes no price keeps the unit the delivery was priced in", async () => {
      const booking = await reservation({
        outbound: at(CARQUEFOU),
        deliveryFee: 16,
        country: "FR",
      });
      const before = await rowOf(booking.id);
      const result = await actions.updateReservation(booking.id, {
        startDate: START,
        endDate: TWO_DAYS,
        delivery: { outbound: sent(at(CARQUEFOU)), return: sent(atStore) },
      });
      assert.equal(result.error, undefined);
      const { row } = await rowOf(booking.id);
      assert.equal(row?.deliveryDistanceUnit, before.row?.deliveryDistanceUnit);
      assert.equal(row?.deliveryFee, before.row?.deliveryFee);
    });

    /** `acceptedFee`: past the maximum distance all the same, at this amount. */
    const create = (outbound: StoredLeg, back: StoredLeg = atStore, acceptedFee?: number) =>
      actions.createManualReservation({
        customerId: CUSTOMER,
        startDate: START,
        endDate: TWO_DAYS,
        items: [{ productId, quantity: 1 }],
        delivery: {
          outbound: sent(outbound),
          return: sent(back),
          beyondRangeAccepted: acceptedFee !== undefined,
        },
        manualDeliveryFee: acceptedFee,
        sendConfirmationEmail: false,
      });
    const bookings = async () => {
      const [row] = await louezDb.db.select({ total: count() }).from(louezDb.reservations);
      return row?.total;
    };
    const TOO_FAR = { maxDistance: 10, unit: "mi" };

    test("a reservation created by hand is priced in miles, and refused past the maximum in miles", async () => {
      const created = await create(at(CARQUEFOU));
      assert.equal(created.error, undefined);
      assert.ok(created.reservationId);
      await assertPricedInMiles(created.reservationId);

      const before = await bookings();
      const far = await create(at(RENNES));
      assert.equal(far.error, "errors.deliveryTooFar");
      assert.deepEqual("errorParams" in far && far.errorParams, TOO_FAR);
      const farBack = await create(atStore, at(RENNES));
      assert.equal(farBack.error, "errors.returnAddressTooFar");
      assert.deepEqual("errorParams" in farBack && farBack.errorParams, TOO_FAR);
      assert.equal(await bookings(), before, "nothing is written");
    });

    test("a creation is held to the maximum the store has once its row is locked", async () => {
      const before = await bookings();
      const shortened = { ...IN_MILES, maximumDistance: 1 };
      const refused = await whileRowHolds(shortened, () => create(at(CARQUEFOU)));
      assert.equal(refused.error, "errors.deliveryTooFar");
      assert.deepEqual("errorParams" in refused && refused.errorParams, {
        maxDistance: 1,
        unit: "mi",
      });
      const turnedOff = { ...IN_MILES, enabled: false };
      const stopped = await whileRowHolds(turnedOff, () => create(at(CARQUEFOU)));
      assert.equal(stopped.error, "errors.deliveryNotEnabled", "never delivered for free");
      assert.equal(await bookings(), before, "nothing is written");
    });

    test("a creation priced from where the store stood before it moved is refused", async () => {
      const before = await bookings();
      const move = (latitude: number) =>
        louezDb.db
          .update(louezDb.stores)
          .set({ latitude: latitude.toFixed(7) })
          .where(eq(louezDb.stores.id, STORE));
      await move(48.1);
      try {
        assert.equal((await create(at(CARQUEFOU))).error, "errors.reservationChangedMeanwhile");
      } finally {
        await move(STORE_POSITION.latitude);
      }
      assert.equal(await bookings(), before, "nothing is written");
    });

    test("an edit that sends a leg past the maximum is refused, and nothing is written", async () => {
      const booking = await reservation({ outbound: at(CARQUEFOU), deliveryFee: 16 });
      const before = await rowOf(booking.id);
      const edit = (outbound: StoredLeg, back: StoredLeg) =>
        actions.updateReservation(booking.id, {
          delivery: { outbound: sent(outbound), return: sent(back) },
        });

      const far = await edit(at(RENNES), atStore);
      assert.equal(far.error, "errors.deliveryTooFar");
      assert.deepEqual("errorParams" in far && far.errorParams, TOO_FAR);
      const farBack = await edit(at(CARQUEFOU), at(RENNES));
      assert.equal(farBack.error, "errors.returnAddressTooFar");
      assert.deepEqual("errorParams" in farBack && farBack.errorParams, TOO_FAR);
      // Within the maximum the action read, past the one the row holds since.
      const shortened = { ...IN_MILES, maximumDistance: 1 };
      const late = await whileRowHolds(shortened, () => edit(at(REZE), atStore));
      assert.equal(late.error, "errors.deliveryTooFar");
      assert.deepEqual(await rowOf(booking.id), before);
    });

    test("16,104 metres booked by hand read back and edit at the price they were created at", async () => {
      await save({ ...saved, delivery: { ...IN_MILES, pricePerMile: 2, maximumDistance: 15 } });
      try {
        const legs = [at(JUST_PAST_TEN_MILES), at(JUST_PAST_TEN_MILES)] as const;
        const created = await create(...legs);
        assert.equal(created.error, undefined);
        assert.ok(created.reservationId);
        const { row } = await rowOf(created.reservationId);
        assert.equal(row?.deliveryFee, "40.04", "10.01 miles at 2.00, twice");
        assert.equal(row?.deliveryDistanceKm, "16.104");
        assert.equal(row?.returnDistanceKm, "16.104");

        // What the edit form reads, and the fee it shows from it.
        const { reservation: read } = await services.getDashboardReservationEditContext({
          storeId: STORE,
          reservationId: created.reservationId,
        });
        assert.ok(read);
        const shown = calculateTotalDeliveryFee(
          Number(read.delivery.deliveryDistanceKm),
          Number(read.delivery.returnDistanceKm),
          { ...IN_MILES, pricePerMile: 2 },
          30,
        ).totalFee;
        assert.equal(shown, 40.04);

        // One day more: a bike at 10.00 a day, and the delivery the form showed.
        const edited = await actions.updateReservation(created.reservationId, {
          startDate: START,
          endDate: THREE_DAYS,
          delivery: { outbound: sent(legs[0]), return: sent(legs[1]) },
          expectedTotal: 30 + shown,
          loadedEditToken: read.editToken,
        });
        assert.equal(edited.error, undefined);
        const after = await rowOf(created.reservationId);
        assert.equal(after.row?.deliveryFee, "40.04");
        assert.equal(after.row?.totalAmount, "70.04");
      } finally {
        await save({ ...saved, delivery: IN_MILES });
      }
    });

    for (const zero of [ON_THE_MERIDIAN, ON_THE_EQUATOR]) {
      test(`a coordinate of 0 is measured, on either leg: ${zero.address} is past the maximum`, async () => {
        const booking = await reservation({ outbound: at(CARQUEFOU), deliveryFee: 16 });
        const before = await rowOf(booking.id);
        const total = await bookings();
        for (const [outbound, back, error] of [
          [at(zero), atStore, "errors.deliveryTooFar"],
          [at(CARQUEFOU), at(zero), "errors.returnAddressTooFar"],
        ] as const) {
          const edited = await actions.updateReservation(booking.id, {
            delivery: { outbound: sent(outbound), return: sent(back) },
          });
          assert.equal(edited.error, error);
          assert.equal((await create(outbound, back)).error, error);
        }
        assert.deepEqual(await rowOf(booking.id), before);
        assert.equal(await bookings(), total, "nothing is written");

        const accepted = await create(at(zero), at(zero), 45);
        assert.equal(accepted.error, undefined);
        assert.ok(accepted.reservationId);
        const { row } = await rowOf(accepted.reservationId);
        assert.equal(Number(row?.deliveryLatitude), zero.latitude);
        assert.equal(row?.deliveryLongitude, zero.longitude.toFixed(7));
        assert.equal(row?.returnLatitude, zero.latitude.toFixed(7));
        assert.equal(row?.returnLongitude, zero.longitude.toFixed(7));
        assert.ok(Number(row?.deliveryDistanceKm) > 100);
        assert.ok(Number(row?.returnDistanceKm) > 100);
      });
    }

    describe("whose own position", () => {
      type Position = { latitude: string | null; longitude: string | null };
      /** The store's position while `action` runs, on its row and in the session. */
      const withStoreAt = async (position: Position, action: () => Promise<void>) => {
        const session = Reflect.get(globalThis, STORE_KEY) as Position;
        const home = { latitude: session.latitude, longitude: session.longitude };
        const move = async (to: Position) => {
          Object.assign(session, to);
          await louezDb.db.update(louezDb.stores).set(to).where(eq(louezDb.stores.id, STORE));
        };
        await move(position);
        try {
          await action();
        } finally {
          await move(home);
        }
      };

      test("holds a coordinate of 0 measures its legs, and holds them to its maximum", () =>
        withStoreAt({ latitude: "47.2125000", longitude: "0.0000000" }, async () => {
          const near = at({ address: "Near", latitude: 47.2125, longitude: 0.05 });
          const created = await create(near);
          assert.equal(created.error, undefined);
          assert.ok(created.reservationId);
          await assertPricedInMiles(created.reservationId);

          const booking = await reservation({ outbound: atStore, deliveryFee: 0 });
          const edit = (outbound: StoredLeg, back: StoredLeg) =>
            actions.updateReservation(booking.id, {
              startDate: START,
              endDate: TWO_DAYS,
              delivery: { outbound: sent(outbound), return: sent(back) },
            });
          assert.equal((await edit(at(CARQUEFOU), atStore)).error, "errors.deliveryTooFar");
          assert.equal((await edit(atStore, at(CARQUEFOU))).error, "errors.returnAddressTooFar");
          assert.equal((await edit(near, atStore)).error, undefined);
          await assertPricedInMiles(booking.id);
        }));

      test("is not set refuses a leg sent to another address, never delivered for free", () =>
        withStoreAt({ latitude: null, longitude: null }, async () => {
          const booking = await reservation({ outbound: at(CARQUEFOU), deliveryFee: 16 });
          const before = await rowOf(booking.id);
          for (const [outbound, back] of [
            [at(REZE), atStore],
            [at(CARQUEFOU), at(REZE)],
          ] as const) {
            const moved = await actions.updateReservation(booking.id, {
              delivery: { outbound: sent(outbound), return: sent(back) },
            });
            assert.equal(moved.error, "errors.storeCoordinatesNotConfigured");
          }
          assert.deepEqual(await rowOf(booking.id), before);
        }));

      for (const [leg, legs] of [
        ["delivery", [at(CARQUEFOU), atStore]],
        ["collection", [atStore, at(CARQUEFOU)]],
      ] as const) {
        test(`is not set any more refuses new dates on a ${leg} to the same address, and keeps its fee`, async () => {
          const created = await create(legs[0], legs[1]);
          assert.equal(created.error, undefined);
          const id = created.reservationId;
          assert.ok(id);
          const before = await rowOf(id);
          assert.ok(Number(before.row?.deliveryFee) > 0);
          const delivery = { outbound: sent(legs[0]), return: sent(legs[1]) };
          const money = async () => {
            const { row } = await rowOf(id);
            return [
              row?.deliveryFee,
              row?.deliveryDistanceKm,
              row?.returnDistanceKm,
              row?.deliveryDistanceUnit,
            ];
          };
          const booked = await money();

          await withStoreAt({ latitude: null, longitude: null }, async () => {
            const repriced = await actions.updateReservation(id, {
              startDate: START,
              endDate: THREE_DAYS,
              delivery,
            });
            assert.equal(repriced.error, "errors.storeCoordinatesNotConfigured");
            assert.deepEqual(await rowOf(id), before, "nothing is written");

            // The same dates and the same address: no price is worked out again.
            const unchanged = await actions.updateReservation(id, {
              startDate: START,
              endDate: TWO_DAYS,
              delivery,
            });
            assert.equal(unchanged.error, undefined);
            assert.deepEqual(await money(), booked);

            // New dates sent without a delivery section: the stored fee stays.
            const dates = await actions.updateReservation(id, {
              startDate: START,
              endDate: THREE_DAYS,
            });
            assert.equal(dates.error, undefined);
            assert.deepEqual(await money(), booked);
          });
        });
      }
    });

    test("a delivery accepted past the maximum keeps its place through an edit of the dates", async () => {
      const accepted = await create(at(RENNES), atStore, 45);
      assert.equal(accepted.error, undefined);
      assert.ok(accepted.reservationId);
      assert.equal((await rowOf(accepted.reservationId)).row?.deliveryFee, "45.00");

      const dates = await actions.updateReservation(accepted.reservationId, {
        startDate: START,
        endDate: THREE_DAYS,
        delivery: { outbound: sent(at(RENNES)), return: sent(atStore) },
      });
      assert.equal(dates.error, undefined);
      const { row } = await rowOf(accepted.reservationId);
      assert.deepEqual(row?.endDate, THREE_DAYS);
      assert.equal(row?.deliveryAddress, RENNES.address);
    });
  });

  test("the same edit of the dates goes through once the leg goes back to the store, with no fee", async () => {
    const booking = await reservation({ outbound: typed("Le Moulin"), deliveryFee: 18 });

    const result = await actions.updateReservation(booking.id, {
      startDate: START,
      endDate: THREE_DAYS,
      delivery: { outbound: sent(atStore), return: sent(atStore) },
    });

    assert.equal(result.error, undefined);
    const { row } = await rowOf(booking.id);
    assert.equal(row?.outboundMethod, "store");
    assert.equal(row?.deliveryAddress, null);
    assert.equal(row?.deliveryFee, "0.00");
    assert.equal(row?.totalAmount, "150.00");
  });

  test("a pickup-only product keeps the legs it was booked with, and refuses a leg moved to an address", async () => {
    const booking = await reservation({ outbound: at(CARQUEFOU), deliveryFee: 18 });
    const setMode = (deliveryMode: "inherit" | "pickup_only") =>
      louezDb.db
        .update(louezDb.products)
        .set({ deliveryMode })
        .where(eq(louezDb.products.id, productId));
    await setMode("pickup_only");
    try {
      // The dates move; the legs stay as booked.
      const kept = await actions.updateReservation(booking.id, {
        startDate: START,
        endDate: THREE_DAYS,
        delivery: { outbound: sent(at(CARQUEFOU)), return: sent(atStore) },
      });
      assert.equal(kept.error, undefined);

      const before = await rowOf(booking.id);
      const moved = await actions.updateReservation(booking.id, {
        startDate: START,
        endDate: THREE_DAYS,
        delivery: { outbound: sent(at(CARQUEFOU)), return: sent(at(REZE)) },
      });
      assert.equal(moved.error, "errors.deliveryNotAllowedForProducts");
      assert.deepEqual(await rowOf(booking.id), before, "nothing is written");

      const pickedUp = await actions.updateReservation(booking.id, {
        startDate: START,
        endDate: THREE_DAYS,
        delivery: { outbound: sent(atStore), return: sent(atStore) },
      });
      assert.equal(pickedUp.error, undefined);

      // Products not allowed their own mode: the leg goes to an address, as the store's own do.
      const session = Reflect.get(globalThis, STORE_KEY) as { settings: Record<string, unknown> };
      const settings = session.settings;
      session.settings = {
        ...settings,
        delivery: { ...DELIVERY, perProductDeliveryModeEnabled: false },
      };
      try {
        const delivered = await actions.updateReservation(booking.id, {
          startDate: START,
          endDate: THREE_DAYS,
          delivery: { outbound: sent(at(CARQUEFOU)), return: sent(atStore) },
        });
        assert.equal(delivered.error, undefined);
      } finally {
        session.settings = settings;
      }
    } finally {
      await setMode("inherit");
    }
  });

  test("in a store that does not deliver, a line added with a product kept delivered only is picked up", async () => {
    const booking = await reservation({ outbound: atStore, deliveryFee: 0 });
    const stage = nextId("prd");
    await louezDb.db.insert(louezDb.products).values({
      id: stage,
      storeId: STORE,
      name: "Stage",
      price: "10.00",
      pricingMode: "day",
      quantity: 10,
      deliveryMode: "delivery_only",
    });
    const session = Reflect.get(globalThis, STORE_KEY) as { settings: Record<string, unknown> };
    const settings = session.settings;
    // No delivery and no pickup points: the form sends no delivery section.
    session.settings = { ...settings, delivery: { ...DELIVERY, enabled: false } };
    try {
      const before = await rowOf(booking.id);
      const result = await actions.updateReservation(booking.id, {
        items: [
          {
            id: booking.itemId,
            productId,
            quantity: 5,
            unitPrice: 10,
            depositPerUnit: 0,
            productSnapshot: { name: "Bike" },
          },
          {
            productId: stage,
            quantity: 1,
            unitPrice: 10,
            depositPerUnit: 0,
            productSnapshot: { name: "Stage" },
          },
        ],
      });
      assert.equal(result.error, undefined, JSON.stringify(result));
      assert.notDeepEqual(await rowOf(booking.id), before, "the line is added");
    } finally {
      session.settings = settings;
    }
  });

  test("in a store that does not deliver, a leg moved to an address is refused", async () => {
    const booking = await reservation({ outbound: atStore, deliveryFee: 0 });
    const session = Reflect.get(globalThis, STORE_KEY) as { settings: Record<string, unknown> };
    const settings = session.settings;
    session.settings = { ...settings, delivery: { ...DELIVERY, enabled: false } };
    try {
      const before = await rowOf(booking.id);
      const result = await actions.updateReservation(booking.id, {
        startDate: START,
        endDate: TWO_DAYS,
        delivery: { outbound: sent(atStore), return: sent(at(CARQUEFOU)) },
      });
      assert.equal(result.error, "errors.deliveryNotEnabled");
      assert.deepEqual(await rowOf(booking.id), before, "nothing is written");
    } finally {
      session.settings = settings;
    }
  });

  test("a reservation with one leg located and one stored without its place refuses any edit", async () => {
    const booking = await reservation({
      outbound: typed("Le Moulin"),
      back: at(REZE),
      deliveryFee: 30,
    });
    const before = await rowOf(booking.id);

    const result = await actions.updateReservation(booking.id, {
      startDate: START,
      endDate: THREE_DAYS,
      delivery: { outbound: sent(typed("Le Moulin")), return: sent(at(REZE)) },
    });

    assert.equal(result.error, "errors.deliveryAddressNotChosen");
    assert.deepEqual(await rowOf(booking.id), before);
  });

  test("a chosen collection added to a delivery stored without its place is refused, and nothing is written", async () => {
    const legacy = typed("Le Moulin");
    const booking = await reservation({ outbound: legacy, deliveryFee: 18 });
    const before = await rowOf(booking.id);

    const result = await actions.updateReservation(booking.id, {
      delivery: { outbound: sent(legacy), return: sent(at(REZE)) },
    });

    assert.equal(result.error, "errors.deliveryAddressNotChosen");
    assert.deepEqual(await rowOf(booking.id), before);
  });

  test("with delivery included, an edit of located legs saves no fee, as the form shows", async () => {
    const included = { currency: "eur", delivery: { ...DELIVERY, mode: "included" } };
    const store = Reflect.get(globalThis, STORE_KEY) as Record<string, unknown>;
    const useSettings = async (settings: unknown) => {
      await louezDb.db
        .update(louezDb.stores)
        .set({ settings: settings as never })
        .where(eq(louezDb.stores.id, STORE));
      Reflect.set(globalThis, STORE_KEY, { ...store, settings });
    };
    await useSettings(included);
    try {
      const booking = await reservation({ outbound: at(CARQUEFOU), deliveryFee: 18 });

      const result = await actions.updateReservation(booking.id, {
        startDate: START,
        endDate: THREE_DAYS,
        delivery: { outbound: sent(at(CARQUEFOU)), return: sent(atStore) },
      });

      assert.equal(result.error, undefined);
      const { row } = await rowOf(booking.id);
      assert.equal(row?.deliveryFee, "0.00");
      assert.equal(row?.totalAmount, "150.00");
    } finally {
      await useSettings(store.settings);
    }
  });

  test("a distance offered since the booking: the stored fee stays until the edit changes the rental or a leg", async () => {
    // Both places are a few kilometres from the store.
    const offering = { currency: "eur", delivery: { ...DELIVERY, freeDistance: 30 } };
    const session = Reflect.get(globalThis, STORE_KEY) as Record<string, unknown>;
    const useSettings = async (settings: unknown) => {
      await louezDb.db
        .update(louezDb.stores)
        .set({ settings: settings as never })
        .where(eq(louezDb.stores.id, STORE));
      Reflect.set(globalThis, STORE_KEY, { ...session, settings });
    };
    const line = (itemId: string, quantity: number) => ({
      id: itemId,
      productId,
      quantity,
      unitPrice: 10,
      depositPerUnit: 0,
      productSnapshot: { name: "Bike" },
    });
    await useSettings(offering);
    try {
      const book = () => reservation({ outbound: at(CARQUEFOU), deliveryFee: 30, country: "FR" });
      const same = { outbound: sent(at(CARQUEFOU)), return: sent(atStore) };

      const kept = await book();
      const before = await rowOf(kept.id);
      const unchanged = await actions.updateReservation(kept.id, {
        startDate: START,
        endDate: TWO_DAYS,
        items: [line(kept.itemId, 5)],
        delivery: same,
        // The total the form shows.
        expectedTotal: 130,
      });
      assert.equal(unchanged.error, undefined, JSON.stringify(unchanged));
      const after = await rowOf(kept.id);
      assert.equal(after.row?.deliveryFee, "30.00");
      assert.equal(after.row?.totalAmount, before.row?.totalAmount);

      for (const [change, input, rental] of [
        ["the dates", { startDate: START, endDate: THREE_DAYS, delivery: same }, 150],
        ["the address", { delivery: { ...same, outbound: sent(at(REZE)) } }, 100],
        ["a quantity", { items: 4, delivery: same }, 80],
      ] as const) {
        const booking = await book();
        const { items, ...rest } = { items: undefined, ...input };
        const result = await actions.updateReservation(booking.id, {
          ...rest,
          ...(items ? { items: [line(booking.itemId, items)] } : {}),
          expectedTotal: rental,
        });
        assert.equal(result.error, undefined, `${change}: ${JSON.stringify(result)}`);
        const { row } = await rowOf(booking.id);
        assert.equal(row?.deliveryFee, "0.00", `${change}: today's tariff`);
        assert.equal(Number(row?.totalAmount), rental, change);
      }
    } finally {
      await useSettings(session.settings);
    }
  });

  test("located legs crossing below the free-delivery amount are priced by the tariff", async () => {
    const booking = await reservation({
      outbound: at(CARQUEFOU),
      back: at(REZE),
      end: THREE_DAYS,
      deliveryFee: 0,
    });

    const result = await actions.updateReservation(booking.id, {
      startDate: START,
      endDate: TWO_DAYS,
      delivery: { outbound: sent(at(CARQUEFOU)), return: sent(at(REZE)) },
    });

    assert.equal(result.error, undefined);
    const { row } = await rowOf(booking.id);
    const fee = await tariff([CARQUEFOU, REZE], 100);
    assert.ok(fee > 0);
    assert.equal(Number(row?.deliveryFee), fee);
    assert.equal(Number(row?.totalAmount), Math.round((100 + fee) * 100) / 100);
  });

  test("located legs crossing above the free-delivery amount become free", async () => {
    const booking = await reservation({
      outbound: at(CARQUEFOU),
      back: at(REZE),
      end: TWO_DAYS,
      deliveryFee: 36,
    });

    const result = await actions.updateReservation(booking.id, {
      startDate: START,
      endDate: THREE_DAYS,
      delivery: { outbound: sent(at(CARQUEFOU)), return: sent(at(REZE)) },
    });

    assert.equal(result.error, undefined);
    const { row } = await rowOf(booking.id);
    assert.equal(row?.deliveryFee, "0.00");
    assert.equal(row?.totalAmount, "150.00");
  });

  test("an edit of a quantity that touches nothing of the located delivery is priced by the tariff", async () => {
    const booking = await reservation({ outbound: at(CARQUEFOU), deliveryFee: 16 });

    const result = await actions.updateReservation(booking.id, {
      items: [
        {
          id: booking.itemId,
          productId,
          quantity: 4,
          unitPrice: 10,
          depositPerUnit: 0,
          productSnapshot: { name: "Bike" },
        },
      ],
      delivery: { outbound: sent(at(CARQUEFOU)), return: sent(atStore) },
    });

    assert.equal(result.error, undefined);
    const { row, items } = await rowOf(booking.id);
    assert.equal(items[0]?.quantity, 4);
    assert.equal(Number(row?.deliveryFee), await tariff([CARQUEFOU, null], 80));
  });

  test("a located address stored without its country, city or postal code edits with no error", async () => {
    const booking = await reservation({ outbound: at(CARQUEFOU), deliveryFee: 16, country: null });

    const result = await actions.updateReservation(booking.id, {
      startDate: START,
      endDate: TWO_DAYS,
      delivery: { outbound: sent(at(CARQUEFOU)), return: sent(atStore) },
    });

    assert.equal(result.error, undefined);
    const { row } = await rowOf(booking.id);
    assert.equal(Number(row?.deliveryFee), await tariff([CARQUEFOU, null], 100));
  });

  for (const leg of ["outbound", "return"] as const) {
    test(`a reservation created by hand with a ${leg === "outbound" ? "delivery" : "collection"} address and no place chosen is refused and not written`, async () => {
      const reservationsOfStore = async () =>
        (
          await louezDb.db
            .select({ total: count() })
            .from(louezDb.reservations)
            .where(eq(louezDb.reservations.storeId, STORE))
        )[0]?.total;
      const before = await reservationsOfStore();
      const unchosen = { method: "address" as const, address: "12 rue de Siam", country: "FR" };

      const result = await actions.createManualReservation({
        customerId: CUSTOMER,
        startDate: START,
        endDate: TWO_DAYS,
        items: [{ productId, quantity: 1 }],
        delivery:
          leg === "outbound"
            ? { outbound: unchosen, return: sent(atStore) }
            : { outbound: sent(at(CARQUEFOU)), return: unchosen },
        sendConfirmationEmail: false,
      });

      assert.equal(
        result.error,
        leg === "outbound" ? "errors.deliveryAddressRequired" : "errors.returnAddressRequired",
      );
      assert.equal(await reservationsOfStore(), before);
    });
  }
});

import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";

import { asc, eq } from "drizzle-orm";

import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";

// The hourly job rolls up the storefront traffic of each store's past days for the
// traffic page. Sales are not rolled up: the dashboard and the statistics procedures
// read them live from payments, so a payment leaves the stats tables' revenue and
// reservations at their defaults.

const STORE = "store_traffic";
const PRODUCT = "prod_traffic";
const LOS_ANGELES = "store_traffic_la";
const SANTIAGO = "store_traffic_scl";

describe("daily traffic aggregation (database)", { skip: skipWithoutTestDatabase() }, () => {
  let database: TestDatabase;
  let louezDb: typeof import("@louez/db");
  let aggregation: typeof import("./aggregation");

  // 15 March 2027 at 00:10 in Paris (UTC+1): the 14th is over there, not in Los Angeles.
  const NOW = new Date("2027-03-14T23:10:00Z");
  const yesterday = new Date("2027-03-14T00:00:00Z");
  const yesterdayNoon = new Date("2027-03-14T11:00:00Z");
  // The same night, 00:10 in Los Angeles (UTC-7).
  const LOS_ANGELES_NOW = new Date("2027-03-15T07:10:00Z");
  const OPENED_AT = new Date("2027-03-14T09:00:00Z");

  const visit = (storeId: string, createdAt: string, sessionId = `session-${createdAt}`) => ({
    storeId,
    sessionId,
    page: "home" as const,
    device: "desktop" as const,
    createdAt: new Date(createdAt),
  });

  const daysOf = (storeId: string) =>
    louezDb.db
      .select({ date: louezDb.dailyStats.date, pageViews: louezDb.dailyStats.pageViews })
      .from(louezDb.dailyStats)
      .where(eq(louezDb.dailyStats.storeId, storeId))
      .orderBy(asc(louezDb.dailyStats.date));

  before(async () => {
    database = await createTestDatabase("daily_traffic");
    louezDb = await import("@louez/db");
    aggregation = await import("./aggregation");
    const { db } = louezDb;

    await db.insert(louezDb.users).values({ id: "u_traffic", email: "owner@traffic.test" });
    await db.insert(louezDb.stores).values({
      id: STORE,
      userId: "u_traffic",
      name: "Traffic",
      slug: "traffic",
      onboardingCompleted: true,
      createdAt: OPENED_AT,
      settings: {
        reservationMode: "payment",
        advanceNoticeMinutes: 0,
        currency: "EUR",
        timezone: "Europe/Paris",
      },
    });
    await db.insert(louezDb.stores).values({
      id: LOS_ANGELES,
      userId: "u_traffic",
      name: "Traffic LA",
      slug: "traffic-la",
      onboardingCompleted: true,
      createdAt: OPENED_AT,
      settings: {
        reservationMode: "payment",
        advanceNoticeMinutes: 0,
        currency: "USD",
        timezone: "America/Los_Angeles",
      },
    });
    // 13 March at 23:30 in Los Angeles, then 14 March at 00:30 and 23:30.
    await db
      .insert(louezDb.pageViews)
      .values(
        ["2027-03-14T07:30:00Z", "2027-03-14T08:30:00Z", "2027-03-15T06:30:00Z"].map((at) =>
          visit(LOS_ANGELES, at),
        ),
      );
    await db.insert(louezDb.products).values({
      id: PRODUCT,
      storeId: STORE,
      name: "Bike",
      price: "10.00",
      pricingMode: "day",
    });
    await db.insert(louezDb.pageViews).values([
      {
        storeId: STORE,
        sessionId: "session-a",
        page: "home",
        device: "mobile",
        createdAt: yesterdayNoon,
      },
      {
        storeId: STORE,
        sessionId: "session-a",
        page: "product",
        productId: PRODUCT,
        device: "mobile",
        createdAt: yesterdayNoon,
      },
    ]);
    await db.insert(louezDb.storefrontEvents).values({
      storeId: STORE,
      sessionId: "session-a",
      eventType: "add_to_cart",
      metadata: { productId: PRODUCT },
      createdAt: yesterdayNoon,
    });
    // A rental paid yesterday: money the job no longer rolls up.
    await db.insert(louezDb.customers).values({
      id: "cust_traffic",
      storeId: STORE,
      email: "ada@traffic.test",
      firstName: "Ada",
      lastName: "L",
    });
    await db.insert(louezDb.reservations).values({
      id: "res_traffic",
      storeId: STORE,
      customerId: "cust_traffic",
      number: "R-1",
      status: "confirmed",
      startDate: yesterdayNoon,
      endDate: NOW,
      subtotalAmount: "100.00",
      depositAmount: "0.00",
      totalAmount: "100.00",
      createdAt: yesterdayNoon,
    });
    await db.insert(louezDb.reservationItems).values({
      reservationId: "res_traffic",
      productId: PRODUCT,
      quantity: 1,
      unitPrice: "100.00",
      depositPerUnit: "0.00",
      totalPrice: "100.00",
      productSnapshot: { name: "Bike", description: null, images: [] },
    });
    await db.insert(louezDb.payments).values({
      reservationId: "res_traffic",
      amount: "100.00",
      type: "rental",
      method: "card",
      status: "completed",
      currency: "EUR",
      paidAt: yesterdayNoon,
    });
  });

  after(async () => {
    await louezDb?.db.$client.end();
    await database?.drop();
  });

  test("the daily aggregation records yesterday's traffic, and no sales", async () => {
    await aggregation.aggregateDailyAnalytics(NOW);
    // A second run writes the same figures.
    await aggregation.aggregateDailyAnalytics(NOW);

    const days = await louezDb.db
      .select()
      .from(louezDb.dailyStats)
      .where(eq(louezDb.dailyStats.storeId, STORE));
    assert.equal(days.length, 1);
    const [day] = days;
    assert.equal(day?.date.getTime(), yesterday.getTime());
    assert.equal(day?.pageViews, 2);
    assert.equal(day?.uniqueVisitors, 1);
    assert.equal(day?.productViews, 1);
    assert.equal(day?.mobileVisitors, 1);
    assert.equal(day?.cartAdditions, 1);
    assert.equal(day?.reservationsCreated, 1);
    assert.equal(day?.revenue, "0.00");
    assert.equal(day?.averageCartValue, "0.00");

    const products = await louezDb.db
      .select()
      .from(louezDb.productStats)
      .where(eq(louezDb.productStats.storeId, STORE));
    assert.deepEqual(
      products.map((row) => ({
        productId: row.productId,
        views: row.views,
        cartAdditions: row.cartAdditions,
        reservations: row.reservations,
        revenue: row.revenue,
      })),
      [{ productId: PRODUCT, views: 1, cartAdditions: 1, reservations: 0, revenue: "0.00" }],
    );
  });

  test("each store's day is its own, rolled up by the first run after it ends", async () => {
    // Midnight in Paris is still the afternoon of the 14th in Los Angeles.
    await aggregation.aggregateDailyAnalytics(NOW);
    assert.deepEqual(await daysOf(LOS_ANGELES), []);

    const run = await aggregation.aggregateDailyAnalytics(LOS_ANGELES_NOW);
    assert.equal(run.storesProcessed, 1);
    assert.deepEqual(await daysOf(LOS_ANGELES), [{ date: yesterday, pageViews: 2 }]);
    // A day already counted whole is left alone.
    assert.equal((await aggregation.aggregateDailyAnalytics(LOS_ANGELES_NOW)).storesProcessed, 0);
  });

  test("a run makes up the days no run counted, a skipped midnight among them", async () => {
    const { db } = louezDb;
    await db.insert(louezDb.stores).values({
      id: SANTIAGO,
      userId: "u_traffic",
      name: "Traffic Santiago",
      slug: "traffic-scl",
      onboardingCompleted: true,
      createdAt: new Date("2026-09-04T12:00:00Z"),
      settings: {
        reservationMode: "payment",
        advanceNoticeMinutes: 0,
        currency: "CLP",
        timezone: "America/Santiago",
      },
    });
    // Santiago goes from 00:00 to 01:00 on 6 September 2026, at 04:00 UTC.
    await db
      .insert(louezDb.pageViews)
      .values([
        visit(SANTIAGO, "2026-09-05T15:00:00Z", "a"),
        visit(SANTIAGO, "2026-09-06T03:59:00Z", "b"),
        visit(SANTIAGO, "2026-09-06T03:59:30Z", "c"),
        visit(SANTIAGO, "2026-09-06T04:00:00Z", "d"),
        visit(SANTIAGO, "2026-09-07T02:59:00Z", "d"),
        visit(SANTIAGO, "2026-09-07T03:00:00Z", "e"),
      ]);
    const [friday, saturday, sunday, monday] = ["04", "05", "06", "07"].map(
      (day) => new Date(`2026-09-${day}T00:00:00Z`),
    );

    await aggregation.aggregateDailyAnalytics(new Date("2026-09-06T04:10:00Z"));
    assert.deepEqual(await daysOf(SANTIAGO), [
      { date: friday, pageViews: 0 },
      { date: saturday, pageViews: 3 },
    ]);

    // Sunday has its own row: Saturday's figures stay.
    await aggregation.aggregateDailyAnalytics(new Date("2026-09-08T12:10:00Z"));
    assert.deepEqual(await daysOf(SANTIAGO), [
      { date: friday, pageViews: 0 },
      { date: saturday, pageViews: 3 },
      { date: sunday, pageViews: 2 },
      { date: monday, pageViews: 1 },
    ]);
  });

  test("a day counted before it was over is counted again, its products included", async () => {
    const { db, dailyStats, pageViews, productStats } = louezDb;
    // What a day counted by another calendar leaves: other figures, a product not seen since.
    await db
      .update(dailyStats)
      .set({ pageViews: 50, updatedAt: yesterday })
      .where(eq(dailyStats.storeId, STORE));
    await db
      .insert(productStats)
      .values({ storeId: STORE, productId: "prod_elsewhere", date: yesterday, views: 9 });
    await db.insert(pageViews).values(visit(STORE, "2027-03-14T12:00:00Z", "session-b"));

    await aggregation.aggregateDailyAnalytics(NOW);
    assert.deepEqual(await daysOf(STORE), [{ date: yesterday, pageViews: 3 }]);
    assert.deepEqual(
      await db
        .select({ productId: productStats.productId, views: productStats.views })
        .from(productStats)
        .where(eq(productStats.storeId, STORE)),
      [{ productId: PRODUCT, views: 1 }],
    );
  });
});

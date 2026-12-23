import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";

import { eq } from "drizzle-orm";

import { createTestDatabase, skipWithoutTestDatabase, type TestDatabase } from "@louez/db/testing";

// The nightly job rolls up yesterday's storefront traffic for the traffic page.
// Sales are not rolled up: the dashboard and the statistics procedures read
// them live from payments, so a payment leaves the stats tables' revenue and
// reservations at their defaults.

const STORE = "store_traffic";
const PRODUCT = "prod_traffic";
const LOS_ANGELES = "store_traffic_la";

describe("daily traffic aggregation (database)", { skip: skipWithoutTestDatabase() }, () => {
  let database: TestDatabase;
  let louezDb: typeof import("@louez/db");
  let aggregation: typeof import("./aggregation");

  // 15 March 2027, 03:00 in Paris (UTC+1): the run aggregates Paris's 14 March.
  const NOW = new Date("2027-03-15T02:00:00Z");
  const yesterday = new Date("2027-03-14T00:00:00Z");
  const yesterdayNoon = new Date("2027-03-14T11:00:00Z");
  // The same day, 03:00 in Los Angeles (UTC-7).
  const LOS_ANGELES_NOW = new Date("2027-03-15T10:00:00Z");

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
      settings: {
        reservationMode: "payment",
        advanceNoticeMinutes: 0,
        currency: "USD",
        timezone: "America/Los_Angeles",
      },
    });
    // 13 March at 23:30 in Los Angeles, then 14 March at 00:30 and 23:30.
    await db.insert(louezDb.pageViews).values(
      ["2027-03-14T07:30:00Z", "2027-03-14T08:30:00Z", "2027-03-15T06:30:00Z"].map(
        (createdAt, index) => ({
          storeId: LOS_ANGELES,
          sessionId: `session-la-${index}`,
          page: "home" as const,
          device: "desktop" as const,
          createdAt: new Date(createdAt),
        }),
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

  test("each store's day is its own, rolled up once its clock reads 3 AM", async () => {
    const losAngelesDays = () =>
      louezDb.db
        .select({ date: louezDb.dailyStats.date, pageViews: louezDb.dailyStats.pageViews })
        .from(louezDb.dailyStats)
        .where(eq(louezDb.dailyStats.storeId, LOS_ANGELES));

    // 3 AM in Paris is still the evening before in Los Angeles.
    assert.equal((await aggregation.aggregateDailyAnalytics(NOW)).storesProcessed, 1);
    assert.deepEqual(await losAngelesDays(), []);

    assert.equal((await aggregation.aggregateDailyAnalytics(LOS_ANGELES_NOW)).storesProcessed, 1);
    assert.deepEqual(await losAngelesDays(), [
      { date: new Date("2027-03-14T00:00:00Z"), pageViews: 2 },
    ]);
  });
});

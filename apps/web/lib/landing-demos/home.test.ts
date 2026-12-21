import assert from "node:assert/strict";
import { test } from "node:test";

import { getDemoProducts } from "./fixtures";
import { createDemoHome } from "./home";
import { createDemoReservationPages } from "./reservations";

const period = { start: new Date("2026-06-18T07:00:00Z"), end: new Date("2026-06-18T16:00:00Z") };
const products = getDemoProducts("en");
const { rows } = createDemoReservationPages(
  period,
  { period, productIndex: 0, quantity: 1, unitPrice: Number(products[0].price), selected: {} },
  "en",
);
const home = createDemoHome({ rows, anchor: period.start, productCount: 4, storeSlug: "velo" });

test("the home is read on the booked day, before its first hand-over", () => {
  assert.ok(home.now < period.start);
  assert.equal(home.timeOfDay, "morning");
  assert.ok(home.departures.length > 0);
  assert.ok(home.departures.every((row) => row.startDate >= home.today));
  assert.equal(home.week.length, 7);
  assert.equal(home.week[0].departures, home.departures.length);
  assert.equal(home.week[0].returns, home.returns.length);
});

test("every request waiting on the owner is counted, the coming ones listed soonest first", () => {
  const waiting = rows.filter((row) => row.status === "pending");
  assert.equal(home.pending.length + home.pastPendingCount, waiting.length);
  assert.equal(home.metrics.pendingReservations, waiting.length);
  assert.ok(home.pending.every((row) => row.startDate >= home.now));
  assert.ok(home.pending.every((row) => row.createdAt < home.now));
  const starts = home.pending.map((row) => row.startDate.getTime());
  assert.deepEqual(
    starts,
    [...starts].sort((a, b) => a - b),
  );
});

test("the month's figures end on its running totals", () => {
  const { metrics } = home;
  assert.equal(metrics.monthSeries.revenue.at(-1), metrics.monthlyRevenue);
  assert.equal(metrics.monthSeries.reservations.at(-1), metrics.reservationsThisMonth);
  assert.equal(metrics.monthSeries.customers.at(-1), metrics.newCustomersThisMonth);
  assert.equal(metrics.monthSeries.revenue.length, 18);
  assert.ok(metrics.reservationsThisMonth > 0);
});

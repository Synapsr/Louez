import assert from "node:assert/strict";
import { test } from "node:test";

import {
  getDashboardSceneExit,
  getDashboardScenePage,
  getReservationsSceneTarget,
} from "./util.dashboard-scene-pages";

test("a dashboard link opens the scene page of its section", () => {
  assert.equal(getDashboardScenePage("/dashboard"), "dashboard");
  assert.equal(getDashboardScenePage("/dashboard/"), "dashboard");
  assert.equal(getDashboardScenePage("/dashboard/reservations"), "reservations");
  assert.equal(getDashboardScenePage("/dashboard/reservations?status=pending"), "reservations");
  assert.equal(getDashboardScenePage("/dashboard/reservations/demo-reservation-3"), "reservations");
  assert.equal(getDashboardScenePage("/dashboard/analytics/traffic"), "analytics");
  assert.equal(getDashboardScenePage("/dashboard/settings/delivery#zones"), "settings");
});

test("anything that is not browsing a page is left to the caller", () => {
  assert.equal(getDashboardScenePage("/dashboard/reservations/new?source=dashboard_header"), null);
  assert.equal(getDashboardScenePage("/dashboard/customers/new"), null);
  assert.equal(getDashboardScenePage("/dashboard/account"), null);
  assert.equal(getDashboardScenePage("/dashboard/reservationsx"), null);
  assert.equal(getDashboardScenePage("/onboarding?new=true"), null);
  assert.equal(getDashboardScenePage("https://velo.louez.io/"), null);
  assert.equal(getDashboardScenePage("mailto:camille@example.com"), null);
});

test("leaving the scene says for what", () => {
  const storefront = "https://velo.louez.io/";
  assert.equal(getDashboardSceneExit("https://velo.louez.io/", storefront), "storefront");
  assert.equal(
    getDashboardSceneExit("/dashboard/reservations/new?source=dashboard_header", storefront),
    "create",
  );
  assert.equal(getDashboardSceneExit("/dashboard/products/new", storefront), "page");
  assert.equal(getDashboardSceneExit("mailto:camille@example.com", storefront), "page");
  assert.equal(getDashboardSceneExit("https://velo.louez.io/", ""), "page");
});

test("a reservations link opens a reservation's file or the list in the view it names", () => {
  assert.deepEqual(
    getReservationsSceneTarget("/dashboard/reservations/demo-reservation-3?source=home_pending"),
    {
      reservationId: "demo-reservation-3",
    },
  );
  assert.deepEqual(
    getReservationsSceneTarget("/dashboard/reservations?view=calendar&date=2026-12-29"),
    {
      view: "calendar",
    },
  );
  assert.deepEqual(getReservationsSceneTarget("/dashboard/reservations?status=pending"), {
    view: "list",
  });
  assert.deepEqual(getReservationsSceneTarget("/dashboard/reservations?view=timeline"), {
    view: "list",
  });
});

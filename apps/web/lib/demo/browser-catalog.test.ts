import assert from "node:assert/strict";
import { test } from "node:test";

import { getDemoCheckoutSummary } from "@/lib/landing-demos/checkout";
import { getDemoCart } from "@/lib/landing-demos/cart";
import { createDemoPeriod } from "@/lib/landing-demos/fixtures";
import { getDemoProductPage } from "@/lib/landing-demos/product-page";
import { createDemoReservationDetail } from "@/lib/landing-demos/reservation-detail";
import { createDemoReservationPages } from "@/lib/landing-demos/reservations";

import { browserCatalog } from "./browser-catalog";
import { DEMO_VERTICAL_KEYS } from "./verticals/types";

for (const trade of DEMO_VERTICAL_KEYS) {
  test(`${trade}: products and prices survive checkout, planning, pickup and return`, () => {
    const catalog = browserCatalog(trade, "fr");
    const period = createDemoPeriod();
    const { products } = catalog;
    for (const product of products) {
      assert.ok(Number(product.quantity) > 0, product.name);
      const page = getDemoProductPage("fr", product.id, false, catalog);
      assert.equal(page.store.name, catalog.name);
      assert.equal(page.product.name, product.name);
      assert.ok(catalog.categories.some((category) => category.id === page.product.category?.id));
    }
    const cart = getDemoCart(
      { [products[0].id]: 2, [products[products.length - 1].id]: 1 },
      period,
      "fr",
      products,
    );
    assert.ok(cart.booking);
    const summary = getDemoCheckoutSummary(cart);
    assert.equal(summary.totals.amountDueNow, cart.summary.total);
    assert.equal(summary.totalDeposit, cart.summary.deposit);
    assert.deepEqual(summary.items, cart.items);
    assert.equal(cart.items.length, 2);
    for (const status of ["confirmed", "ongoing", "completed"] as const) {
      const pages = createDemoReservationPages(period, cart.booking, "fr", false, products, status);
      const { reservation } = createDemoReservationDetail(
        pages.bookings[0],
        period,
        0,
        status,
        "fr",
        catalog,
      );
      assert.equal(reservation.number, pages.rows[0].number);
      assert.equal(reservation.pickupLocationSnapshot.name, catalog.name);
      assert.equal(pages.calendar[0].status, status);
      assert.equal(pages.rows[0].depositStatus, reservation.depositStatus);
      assert.deepEqual(
        reservation.items?.map((item) => item.product?.name),
        cart.items.map((item) => item.productName),
      );
      assert.ok(reservation.items?.every((item) => Array.isArray(item.assignedUnits)));
      assert.equal(Number(reservation.totalAmount), cart.summary.total);
      assert.equal(Number(reservation.depositAmount), cart.summary.deposit);
      assert.equal(reservation.depositStatus, status === "completed" ? "released" : "authorized");
      assert.equal(
        reservation.activity[0].activityType,
        status === "completed"
          ? "returned"
          : status === "ongoing"
            ? "picked_up"
            : "deposit_authorized",
      );
    }
  });
}

test("the ski and event shops read in English outside French, with nothing left untranslated", () => {
  for (const trade of ["ski", "evenementiel"] as const) {
    const french = browserCatalog(trade, "fr");
    for (const locale of ["en", "de", "ja"] as const) {
      const catalog = browserCatalog(trade, locale);
      assert.equal(catalog.products.length, french.products.length);
      catalog.products.forEach((product, index) => {
        assert.notEqual(product.name, french.products[index].name, product.id);
        assert.notEqual(
          catalog.descriptions[product.id],
          french.descriptions[product.id],
          product.id,
        );
      });
      catalog.categories.forEach((category, index) => {
        assert.equal(category.id, french.categories[index].id);
        if (category.id !== "Skis" && category.id !== "Snowboard") {
          assert.notEqual(category.name, french.categories[index].name, category.id);
        }
      });
    }
  }
});

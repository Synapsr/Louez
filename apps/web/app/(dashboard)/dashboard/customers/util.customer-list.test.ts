import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { getCustomerListName, hasCustomerListFilters } from "./util.customer-list";

describe("getCustomerListName", () => {
  test("names a business by its company", () => {
    assert.equal(
      getCustomerListName({
        customerType: "business",
        firstName: "Camille",
        lastName: "Atelier",
        companyName: "Atelier Pointu",
      }),
      "Atelier Pointu",
    );
  });

  test("falls back to the person when a business has no company name", () => {
    assert.equal(
      getCustomerListName({
        customerType: "business",
        firstName: "Camille",
        lastName: "Atelier",
        companyName: null,
      }),
      "Camille Atelier",
    );
  });

  test("names an individual by first and last name", () => {
    assert.equal(
      getCustomerListName({
        customerType: "individual",
        firstName: "Lucie",
        lastName: "Habituée",
        companyName: "Ignored",
      }),
      "Lucie Habituée",
    );
  });
});

describe("hasCustomerListFilters", () => {
  test("ignores search, sort and paging", () => {
    assert.equal(
      hasCustomerListFilters(new URLSearchParams("search=lucie&sort=name&page=2&pageSize=50")),
      false,
    );
  });

  test("ignores the type when it is all", () => {
    assert.equal(hasCustomerListFilters(new URLSearchParams("type=all")), false);
  });

  test("sees a type, an origin, a channel or a creation date", () => {
    for (const query of [
      "type=business",
      "source=partner",
      "channel=storefront",
      "createdFrom=2026-01-01",
      "createdTo=2026-12-31",
    ]) {
      assert.equal(hasCustomerListFilters(new URLSearchParams(query)), true, query);
    }
  });
});

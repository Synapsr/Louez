import assert from "node:assert/strict";
import { test } from "node:test";

import { formatAddress, formatHandoverPlace, parseCivilDate } from "./util.preparation-sheet";

const address = { address: "2 River Road", city: "Brest", postalCode: "29200", country: "FR" };

test("an address reads on one line, its country last", () => {
  assert.equal(formatAddress(address), "2 River Road, 29200 Brest, FR");
  assert.equal(
    formatAddress({
      address: "1 Quay 29200 Brest",
      city: "Brest",
      postalCode: "29200",
      country: null,
    }),
    "1 Quay 29200 Brest",
  );
  assert.equal(formatAddress({ address: null, city: null, postalCode: null, country: null }), null);
});

test("a leg names the store location, or the customer's address", () => {
  assert.equal(
    formatHandoverPlace({
      method: "store",
      location: { name: "Harbour kiosk", ...address },
      address: null,
    }),
    "Harbour kiosk · 2 River Road, 29200 Brest, FR",
  );
  assert.equal(
    formatHandoverPlace({ method: "address", location: null, address }),
    "2 River Road, 29200 Brest, FR",
  );
  assert.equal(formatHandoverPlace({ method: "store", location: null, address: null }), null);
  assert.equal(formatHandoverPlace({ method: "address", location: null, address: null }), null);
});

test("a date field's day is its midnight in UTC, and anything else is no day", () => {
  assert.equal(parseCivilDate("2030-06-01")?.toISOString(), "2030-06-01T00:00:00.000Z");
  assert.equal(parseCivilDate(" 2024-02-29 ")?.toISOString(), "2024-02-29T00:00:00.000Z");
  for (const value of ["2030-02-31", "2030-13-01", "01/06/2030", "2030-06-01T10:00:00Z", ""]) {
    assert.equal(parseCivilDate(value), null, value);
  }
});

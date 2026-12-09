import assert from "node:assert/strict";
import { test } from "node:test";

import { formatAddress, formatHandoverPlace } from "./util.preparation-sheet";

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

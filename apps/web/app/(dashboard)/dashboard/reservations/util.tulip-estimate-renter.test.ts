import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { buildTulipEstimateRenter } from "./util.tulip-estimate-renter";

describe("the renter of a cover's price before the customer is chosen", () => {
  test("is the store itself, as an individual, in its country", () => {
    assert.deepEqual(
      buildTulipEstimateRenter({
        name: "Ar Mor Location",
        email: " contact@armor.test ",
        phone: "+33 2 98 00 00 00",
        address: "14 quai d'Aiguillon",
        country: "FR",
      }),
      {
        customerType: "individual",
        companyName: null,
        firstName: "Ar Mor Location",
        lastName: "Estimation",
        email: "contact@armor.test",
        phone: "+33 2 98 00 00 00",
        address: "14 quai d'Aiguillon",
        city: "",
        postalCode: "",
        country: "FR",
      },
    );
  });

  test("gives no estimate for a store without a contact e-mail", () => {
    assert.equal(
      buildTulipEstimateRenter({
        name: "X",
        email: null,
        phone: null,
        address: null,
        country: "FR",
      }),
      null,
    );
    assert.equal(
      buildTulipEstimateRenter({
        name: "X",
        email: "  ",
        phone: null,
        address: null,
        country: "FR",
      }),
      null,
    );
  });

  test("keeps missing phone and address empty", () => {
    const renter = buildTulipEstimateRenter({
      name: "X",
      email: "x@x.test",
      phone: null,
      address: null,
      country: "BE",
    });
    assert.equal(renter?.phone, "");
    assert.equal(renter?.address, "");
    assert.equal(renter?.country, "BE");
  });
});

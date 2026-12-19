import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { productFormFieldPlace } from "./util.product-form-field-section";

// A save refused by validation on the product page opens the tab holding the
// first faulty field, so the field it scrolls to is on screen.
describe("productFormFieldPlace", () => {
  it("names the tab of each part of the form", () => {
    assert.equal(productFormFieldPlace("name"), "product");
    assert.equal(productFormFieldPlace("basePriceDuration"), "pricing");
    assert.equal(productFormFieldPlace("rateTiers"), "pricing");
    assert.equal(productFormFieldPlace("units"), "stock");
    assert.equal(productFormFieldPlace("accessories"), "accessories");
  });

  it("keeps the delivery mode apart: it sits beside the inventory, not in the stock dialog", () => {
    assert.equal(productFormFieldPlace("deliveryMode"), "delivery");
  });

  it("has no tab for what the header holds or an unknown field", () => {
    assert.equal(productFormFieldPlace("status"), null);
    assert.equal(productFormFieldPlace("nope"), null);
  });
});

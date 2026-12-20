import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { PRODUCT_NAME_MAX_LENGTH, productCopyName } from "./util.product-copy-name";

// Duplicating a product names the copy « <name> (copie) » on the client: a
// name near the limit must not make the copy's name too long to save.
describe("productCopyName", () => {
  it("adds the suffix after the name", () => {
    assert.equal(productCopyName("Kayak", "(copie)"), "Kayak (copie)");
  });

  it("shortens a long name so the copy stays within the limit", () => {
    const long = "a".repeat(PRODUCT_NAME_MAX_LENGTH - 2);
    const copy = productCopyName(long, "(copie)");
    assert.equal(copy.length, PRODUCT_NAME_MAX_LENGTH);
    assert.ok(copy.endsWith(" (copie)"));
  });

  it("does not leave a space before the suffix twice", () => {
    const name = `${"a".repeat(PRODUCT_NAME_MAX_LENGTH - 9)} bcd`;
    assert.equal(
      productCopyName(name, "(copie)"),
      `${"a".repeat(PRODUCT_NAME_MAX_LENGTH - 9)} (copie)`,
    );
  });
});

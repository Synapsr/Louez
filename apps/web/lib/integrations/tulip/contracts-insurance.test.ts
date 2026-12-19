import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { isTulipInsuranceCandidateItem } from "./contracts-insurance";

describe("the lines a reservation's Tulip contract may cover", () => {
  const line = (overrides: Partial<Parameters<typeof isTulipInsuranceCandidateItem>[0]>) => ({
    productId: "bike",
    isCustomItem: false,
    ...overrides,
  });

  test("a line recorded before per-line insurance follows the reservation: covered", () => {
    assert.equal(isTulipInsuranceCandidateItem(line({ tulipInsured: null })), true);
    assert.equal(isTulipInsuranceCandidateItem(line({})), true);
  });

  test("a line chosen insured is covered, one left out is not", () => {
    assert.equal(isTulipInsuranceCandidateItem(line({ tulipInsured: true })), true);
    assert.equal(isTulipInsuranceCandidateItem(line({ tulipInsured: false })), false);
  });

  test("a custom item or a line without a product is never covered", () => {
    assert.equal(isTulipInsuranceCandidateItem(line({ isCustomItem: true })), false);
    assert.equal(
      isTulipInsuranceCandidateItem(line({ productId: null, tulipInsured: true })),
      false,
    );
  });

  test("mixed lines: only the insured ones and the legacy ones stay", () => {
    const items = [
      line({ productId: "bike", tulipInsured: true }),
      line({ productId: "helmet", tulipInsured: false }),
      line({ productId: "trailer", tulipInsured: null }),
      line({ productId: null, isCustomItem: true }),
    ];
    assert.deepEqual(
      items.filter(isTulipInsuranceCandidateItem).map((item) => item.productId),
      ["bike", "trailer"],
    );
  });
});

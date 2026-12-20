import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  hasReservationInsuranceCoverage,
  isReservationItemInsured,
  isTulipInsuranceCandidateItem,
} from "./util.reservation-insurance";

test("products registered with Tulip do not insure an unselected pending reservation", () => {
  const reservation = {
    status: "pending",
    tulipInsuranceOptIn: false,
    tulipInsuranceAmount: null,
    tulipContractId: null,
    tulipContractStatus: null,
    items: [{ productId: "bike" }, { productId: "cargo-bike" }],
  };
  assert.equal(hasReservationInsuranceCoverage(reservation), false);
});

test("manual coverage is visible even when there is no public offer or customer charge", () => {
  const reservation = {
    publicMode: "no_public",
    tulipInsuranceOptIn: true,
    tulipInsuranceAmount: "0.00",
    tulipContractId: "contract-manual",
    tulipContractStatus: "created",
  };
  assert.equal(hasReservationInsuranceCoverage(reservation), true);
  assert.equal(
    hasReservationInsuranceCoverage({ ...reservation, tulipContractStatus: "updated" }),
    true,
  );
});

test("selecting or paying for coverage is insufficient before the contract exists", () => {
  const reservation = {
    tulipInsuranceOptIn: true,
    tulipInsuranceAmount: "7.50",
    tulipContractId: null,
    tulipContractStatus: null,
  };
  assert.equal(hasReservationInsuranceCoverage(reservation), false);
  assert.equal(
    hasReservationInsuranceCoverage({ ...reservation, tulipContractStatus: "creating" }),
    false,
  );
});

test("cancelled or failed coverage cannot be restored by old selection or billing fields", () => {
  for (const status of ["cancelled", "failed", "not_required", "creating", "unknown"]) {
    assert.equal(
      hasReservationInsuranceCoverage({
        tulipContractId: "stale-contract",
        tulipContractStatus: status,
      }),
      false,
    );
  }
});

test("legacy contract identifiers remain recognized without a lifecycle status", () => {
  assert.equal(
    hasReservationInsuranceCoverage({
      tulipContractId: "legacy-contract",
      tulipContractStatus: null,
    }),
    true,
  );
});

test("a missing or blank contract identifier never establishes coverage", () => {
  for (const id of [null, "", "   "]) {
    assert.equal(
      hasReservationInsuranceCoverage({ tulipContractId: id, tulipContractStatus: "created" }),
      false,
    );
  }
});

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

test("a badge requires both a covered product and a line the team did not exclude", () => {
  const covered = new Set(["bike"]);
  assert.equal(isReservationItemInsured({ productId: "bike", tulipInsured: null }, covered), true);
  assert.equal(
    isReservationItemInsured({ productId: "bike", tulipInsured: false }, covered),
    false,
  );
  assert.equal(
    isReservationItemInsured({ productId: "helmet", tulipInsured: true }, covered),
    false,
  );
});

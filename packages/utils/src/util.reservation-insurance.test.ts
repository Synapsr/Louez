import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  getReservationInsuranceItems,
  getReservationInsuranceSelection,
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

describe("the lines that carry the insurance premium", () => {
  const line = (
    name: string,
    extra: { taxExempt?: boolean | null; isCustomItem?: boolean } = {},
  ) => ({
    isCustomItem: true,
    productSnapshot: { name },
    totalPrice: "30.00",
    ...extra,
  });
  const read = (
    items: Array<ReturnType<typeof line>>,
    tulipInsuranceOptIn: boolean | null,
    tulipInsuranceAmount: string | null,
  ) => {
    const reservation = { items, tulipInsuranceOptIn, tulipInsuranceAmount };
    return {
      lines: getReservationInsuranceItems(reservation).map((item) => items.indexOf(item)),
      ...getReservationInsuranceSelection(reservation),
    };
  };

  test("what a line recorded says it, whatever the reservation holds now", () => {
    const own = line("Garantie casse/vol", { taxExempt: false });
    const premium = line("Garantie casse/vol", { taxExempt: true });
    assert.deepEqual(read([own, premium], true, "30.00"), { lines: [1], optIn: true, amount: 30 });
    assert.deepEqual(read([own], false, null), { lines: [], optIn: false, amount: 0 });
    // Left by an insurance taken off since: never a sale of the store.
    assert.deepEqual(read([premium], false, null), { lines: [0], optIn: false, amount: 0 });
  });

  test("a line that recorded nothing is the insurance's on an insured reservation only", () => {
    const named = line(" garantie casse/vol ");
    assert.deepEqual(read([named], true, "30.00"), { lines: [0], optIn: true, amount: 30 });
    assert.deepEqual(read([named], false, null), { lines: [], optIn: false, amount: 0 });
    assert.deepEqual(read([named], null, "30.00"), { lines: [0], optIn: false, amount: 30 });
  });

  test("a row older than its insurance columns says it by its lines alone", () => {
    const items = [line("Breakage/theft coverage"), line("Tent"), line("Garantie casse/vol")];
    assert.deepEqual(read(items, null, null), { lines: [0, 2], optIn: true, amount: 60 });
    assert.deepEqual(read([line("Tent")], null, null), { lines: [], optIn: false, amount: 0 });
    const product = line("Garantie casse/vol", { isCustomItem: false });
    assert.deepEqual(read([product], null, null), { lines: [], optIn: false, amount: 0 });
  });
});

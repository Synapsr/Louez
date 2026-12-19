import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { getDashboardTulipInsuranceModeFromSettings } from "@/lib/integrations/tulip/settings";

import {
  insuredQuoteItems,
  isProductInsured,
  newReservationInsuranceDefault,
  tulipInsuranceDisplay,
} from "./tulip-line-insurance";

describe("the new reservation's insurance, product by product", () => {
  test("insurable products start insured, also for a store hidden on its storefront (as in production)", () => {
    const modeOf = (publicMode: "required" | "optional" | "no_public", enabled = true) =>
      getDashboardTulipInsuranceModeFromSettings({ enabled, publicMode });
    assert.equal(newReservationInsuranceDefault(modeOf("required")), true);
    assert.equal(newReservationInsuranceDefault(modeOf("optional")), true);
    assert.equal(newReservationInsuranceDefault(modeOf("no_public")), true);
    assert.equal(newReservationInsuranceDefault(modeOf("optional", false)), false);
  });

  test("a product is insured by its choice, else by the default; never without Tulip", () => {
    const base = { insurable: true, defaultInsured: true };
    assert.equal(isProductInsured({ ...base, mode: "optional", choice: undefined }), true);
    assert.equal(isProductInsured({ ...base, mode: "optional", choice: false }), false);
    assert.equal(
      isProductInsured({ ...base, mode: "optional", choice: undefined, defaultInsured: false }),
      false,
    );
    assert.equal(isProductInsured({ ...base, mode: "required", choice: false }), true);
    assert.equal(isProductInsured({ ...base, mode: "no_public", choice: true }), false);
    assert.equal(
      isProductInsured({ ...base, insurable: false, mode: "required", choice: true }),
      false,
    );
  });

  test("Tulip is asked to quote the insured products' lines only", () => {
    const insured = new Set(["bike"]);
    assert.deepEqual(
      insuredQuoteItems(
        [
          { productId: "bike", quantity: 2 },
          { productId: "helmet", quantity: 1 },
          { productId: "bike", quantity: 0 },
        ],
        (productId) => insured.has(productId),
      ),
      [{ productId: "bike", quantity: 2 }],
    );
  });

  test("priced before the customer as an estimate; included reads as such", () => {
    const base = {
      insuredCount: 2,
      hasCustomer: true,
      isLoading: false,
      inclusionEnabled: false,
      amount: 0,
    };
    assert.deepEqual(tulipInsuranceDisplay({ ...base, insuredCount: 0 }), { state: "none" });
    assert.deepEqual(tulipInsuranceDisplay({ ...base, hasCustomer: false, amount: 9 }), {
      state: "amount",
      insuredCount: 2,
      amount: 9,
      estimated: true,
    });
    assert.deepEqual(tulipInsuranceDisplay({ ...base, hasCustomer: false, needsCustomer: true }), {
      state: "awaitingCustomer",
      insuredCount: 2,
    });
    assert.deepEqual(tulipInsuranceDisplay({ ...base, isLoading: true }), {
      state: "loading",
      insuredCount: 2,
    });
    assert.deepEqual(tulipInsuranceDisplay({ ...base, inclusionEnabled: true }), {
      state: "included",
      insuredCount: 2,
    });
    assert.deepEqual(tulipInsuranceDisplay({ ...base, amount: 5.9 }), {
      state: "amount",
      insuredCount: 2,
      amount: 5.9,
      estimated: false,
    });
  });
});

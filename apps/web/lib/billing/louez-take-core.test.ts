import assert from "node:assert/strict";
import { describe, test } from "node:test";

import type { FeePolicy } from "./fees";
import {
  type FeeScheme,
  type SchemePolicy,
  feeSchemeOf,
  formatLouezTake,
  formatRate,
  offlinePaymentTake,
  onlinePaymentTake,
  plannedLegacyTake,
  pricingLabel,
  recordedLegacyTake,
  serviceReservationTake,
} from "./louez-take-core";

// What the platform's Discord lines say Louez gets from a transaction. The rates and
// amounts below are made up for the test; the formulas are fees.ts's and the legacy
// planner's, which their own tests pin down.

const ALLOWED = { allowed: true } as const;

const percent = (
  rateBps: number,
  extra: Partial<{ minMinor: number; excludeInsurance: boolean }> = {},
): FeePolicy["applicationFee"] => ({
  kind: "percent",
  rateBps,
  minMinor: extra.minMinor ?? 0,
  maxMinor: null,
  excludeInsurance: extra.excludeInsurance ?? true,
  appliesTo: ["rental", "extension", "adjustment"],
});

const serviceTerms = (applicationFee: FeePolicy["applicationFee"], marketplaceFeeMinor = 0) =>
  ({
    invoicing: "service",
    currency: "EUR",
    applicationFee,
    marketplaceFeeMinor,
    reservations: ALLOWED,
  }) as const;

const policy = (
  source: SchemePolicy["source"],
  legacyBillingApplies: boolean,
  terms: SchemePolicy["terms"],
): SchemePolicy => ({ source, legacyBillingApplies, terms });

const legacyTerms = {
  invoicing: "louez_legacy",
  currency: null,
  applicationFee: { kind: "none" },
  marketplaceFeeMinor: 0,
  reservations: ALLOWED,
} as const;

const noFacts = {
  isMarketplace: false,
  marketplaceWaived: false,
  marketplaceAlreadyTaken: false,
  reservationAlreadyBillable: false,
  reservationFeeAlreadyTaken: false,
};

describe("feeSchemeOf", () => {
  test("a store Louez's legacy code bills is on the legacy tariff", () => {
    assert.deepEqual(feeSchemeOf(policy("legacy", true, legacyTerms)), { kind: "legacy" });
    // Its own version that keeps the legacy code billing it.
    assert.deepEqual(feeSchemeOf(policy("store", true, legacyTerms)), { kind: "legacy" });
  });

  test("a store the service bills follows its policy's fee", () => {
    assert.deepEqual(feeSchemeOf(policy("default", false, serviceTerms(percent(250)))), {
      kind: "percent",
      rateBps: 250,
    });
    assert.deepEqual(
      feeSchemeOf(
        policy("store", false, serviceTerms({ kind: "per_reservation", amountMinor: 50 })),
      ),
      { kind: "per_reservation" },
    );
    assert.deepEqual(feeSchemeOf(policy("store", false, serviceTerms({ kind: "none" }))), {
      kind: "free",
    });
  });

  test("a new store with no policy in force is unknown, billing off is free", () => {
    assert.deepEqual(
      feeSchemeOf(policy("fail_closed", false, { ...legacyTerms, invoicing: "service" })),
      { kind: "unknown" },
    );
    assert.deepEqual(
      feeSchemeOf(policy("built_in", false, { ...legacyTerms, invoicing: "none" })),
      {
        kind: "free",
      },
    );
  });
});

describe("pricingLabel", () => {
  const legacy: FeeScheme = { kind: "legacy" };
  test("a plan in force wins over the tariff", () => {
    assert.equal(pricingLabel("pro", legacy), "Pro");
    assert.equal(pricingLabel("ultra", { kind: "percent", rateBps: 250 }), "Ultra");
  });

  test("otherwise the tariff", () => {
    assert.equal(pricingLabel(null, legacy), "Ancien tarif");
    assert.equal(pricingLabel(null, { kind: "per_reservation" }), "Ancien tarif");
    assert.equal(pricingLabel(null, { kind: "percent", rateBps: 250 }), "2,5 %");
    assert.equal(pricingLabel(null, { kind: "free" }), "Sans frais");
    assert.equal(pricingLabel(null, { kind: "unknown" }), "Tarif inconnu");
  });

  test("a rate is written the French way", () => {
    assert.equal(formatRate(250), "2,5 %");
    assert.equal(formatRate(1000), "10 %");
  });
});

describe("onlinePaymentTake", () => {
  // Any version written by the fee code: only its presence matters here.
  const version = 4;
  test("the fee Stripe took, from the payment's fee metadata", () => {
    assert.deepEqual(
      onlinePaymentTake(
        { appFeeMetadataVersion: version, appFeeTotalMinor: 300 },
        { kind: "percent", rateBps: 250 },
      ),
      { state: "taken", minor: 300 },
    );
    assert.deepEqual(
      onlinePaymentTake(
        { appFeeMetadataVersion: version, appFeeTotalMinor: 50 },
        { kind: "legacy" },
      ),
      { state: "taken", minor: 50 },
    );
  });

  test("a session without fee metadata", () => {
    assert.deepEqual(
      onlinePaymentTake(
        { appFeeMetadataVersion: null, appFeeTotalMinor: null },
        { kind: "legacy" },
      ),
      { state: "unknown" },
    );
    assert.equal(
      onlinePaymentTake({ appFeeMetadataVersion: null, appFeeTotalMinor: null }, { kind: "free" }),
      null,
    );
  });
});

describe("legacy tariff", () => {
  test("a recorded reservation says what its rows say", () => {
    assert.equal(recordedLegacyTake([]), null);
    assert.deepEqual(
      recordedLegacyTake([{ source: "free", status: "collected", amountCents: 0 }]),
      {
        state: "free",
      },
    );
    assert.deepEqual(
      recordedLegacyTake([{ source: "online", status: "collected", amountCents: 50 }]),
      {
        state: "taken",
        minor: 50,
      },
    );
    assert.deepEqual(
      recordedLegacyTake([
        { source: "manual", status: "pending", amountCents: 50 },
        { source: "marketplace_online", status: "collected", amountCents: 90 },
      ]),
      { state: "due", minor: 140 },
    );
  });

  test("a reservation not recorded yet: the planner's fee, or a free one", () => {
    assert.deepEqual(
      plannedLegacyTake({ plannedMinor: 30, onPayAsYouGo: true, freeReservationsRemaining: 0 }),
      { state: "due", minor: 30 },
    );
    assert.deepEqual(
      plannedLegacyTake({ plannedMinor: 0, onPayAsYouGo: true, freeReservationsRemaining: 3 }),
      { state: "free" },
    );
    // A store on a plan pays no fee per reservation: nothing, not a free one.
    assert.deepEqual(
      plannedLegacyTake({ plannedMinor: 0, onPayAsYouGo: false, freeReservationsRemaining: 3 }),
      { state: "due", minor: 0 },
    );
  });
});

describe("percent tariff", () => {
  const terms = serviceTerms(percent(400), 90);

  test("a new reservation owes the commission on its total less insurance", () => {
    assert.deepEqual(
      serviceReservationTake(terms, {
        totalInclTaxMinor: 12_000,
        insuranceMinor: 2_000,
        currency: "EUR",
        facts: noFacts,
      }),
      { state: "due", minor: 400 },
    );
  });

  test("a marketplace booking adds the marketplace fee", () => {
    assert.deepEqual(
      serviceReservationTake(terms, {
        totalInclTaxMinor: 10_000,
        insuranceMinor: 0,
        currency: "EUR",
        facts: { ...noFacts, isMarketplace: true },
      }),
      { state: "due", minor: 490 },
    );
  });

  test("a payment recorded by hand owes the commission on its gross, rounded as fees.ts does", () => {
    assert.deepEqual(
      offlinePaymentTake(terms, {
        grossMinor: 1_234,
        currency: "EUR",
        kind: "rental",
        insuranceShareMinor: 0,
      }),
      // 4 % of 12.34 is 0.4936, rounded half up.
      { state: "due", minor: 49 },
    );
    assert.deepEqual(
      offlinePaymentTake(serviceTerms(percent(400, { minMinor: 150 })), {
        grossMinor: 1_000,
        currency: "EUR",
        kind: "rental",
        insuranceShareMinor: 0,
      }),
      { state: "due", minor: 150 },
    );
  });

  test("a kind the policy does not name owes nothing", () => {
    assert.deepEqual(
      offlinePaymentTake(terms, {
        grossMinor: 50_000,
        currency: "EUR",
        kind: "deposit",
        insuranceShareMinor: 0,
      }),
      { state: "due", minor: 0 },
    );
  });
});

describe("formatLouezTake", () => {
  test("what Louez got or will get, in bold", () => {
    assert.equal(
      formatLouezTake({ state: "taken", minor: 480 }, "eur"),
      " · **Louez a récupéré 4.80 EUR**",
    );
    assert.equal(
      formatLouezTake({ state: "due", minor: 30 }, "EUR"),
      " · **Louez récupérera 0.30 EUR**",
    );
    assert.equal(formatLouezTake({ state: "free" }, "EUR"), " · **Louez : réservation offerte**");
    assert.equal(formatLouezTake({ state: "unknown" }, "EUR"), " · **Louez : montant inconnu**");
    assert.equal(
      formatLouezTake({ state: "due", minor: 500 }, "JPY"),
      " · **Louez récupérera 500 JPY**",
    );
  });

  test("nothing when Louez gets nothing", () => {
    assert.equal(formatLouezTake(null, "EUR"), "");
    assert.equal(formatLouezTake({ state: "due", minor: 0 }, "EUR"), "");
    assert.equal(formatLouezTake({ state: "taken", minor: 0 }, "EUR"), "");
  });
});

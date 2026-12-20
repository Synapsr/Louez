import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { policyV1Schema } from "@/lib/billing-sync/policies";

import { canManageBilling, policyLabel, reservationGateBanner } from "./reservation-gate-banner";

// The dashboard's card gate banner (louez-billing docs/api, README §8.4): a closed gate
// with its reason, a notice with the service's `labels.notice`.

function policy(overrides: Record<string, unknown>) {
  return policyV1Schema.parse({
    schema: "louez.billing.policy/1",
    storeId: "store_banner_0123456789",
    version: 1,
    effectiveFrom: "2026-12-01T00:00:00Z",
    issuedAt: "2026-11-20T10:00:00Z",
    newStoresCreatedFrom: null,
    offerKey: "test-legacy",
    invoicing: "louez_legacy",
    currency: "EUR",
    applicationFee: { kind: "none" },
    marketplaceFeeMinor: 0,
    reservations: { allowed: true },
    notice: null,
    stripeCustomerId: null,
    labels: { offer: { fr: "Offre de test", en: "Test offer" }, notice: null },
    ...overrides,
  });
}

const NOTICE_LABELS = { fr: "Ajoutez une carte.", en: "Add a card.", de: "Karte hinzufügen." };

describe("reservationGateBanner", () => {
  const OPEN = { reservations: { allowed: true as const } };
  const closed = (reason: "payment_method_required" | "payment_overdue") => ({
    reservations: { allowed: false as const, reason },
  });

  test("an allowed policy with no notice, M2's only shape, shows nothing", () => {
    assert.equal(reservationGateBanner({ terms: OPEN, policy: policy({}) }, "fr"), null);
  });

  test("the built-in and legacy policies show nothing", () => {
    assert.equal(reservationGateBanner({ terms: OPEN, policy: null }, "en"), null);
  });

  test("a closed gate pauses and says why, in Louez's words rather than the service's label", () => {
    const blocked = policy({
      reservations: { allowed: false, reason: "payment_overdue" },
      notice: { kind: "payment_method_missing", blockAt: null },
      labels: { offer: { fr: "Offre", en: "Offer" }, notice: NOTICE_LABELS },
    });
    assert.deepEqual(
      reservationGateBanner({ terms: closed("payment_overdue"), policy: blocked }, "de"),
      { kind: "paused", reason: "payment_overdue" },
    );
  });

  test("fail closed: no version, so no billing card yet", () => {
    assert.deepEqual(
      reservationGateBanner({ terms: closed("payment_method_required"), policy: null }, "fr"),
      { kind: "paused", reason: "payment_method_required" },
    );
  });

  test("a notice before its block is a notice, with the service's label in the reader's language", () => {
    const scheduled = policy({
      notice: { kind: "card_removed", blockAt: "2027-02-14T00:00:00Z" },
      labels: { offer: { fr: "Offre", en: "Offer" }, notice: NOTICE_LABELS },
    });
    assert.deepEqual(reservationGateBanner({ terms: OPEN, policy: scheduled }, "fr"), {
      kind: "notice",
      label: "Ajoutez une carte.",
    });
    // A language the service did not write falls back to English.
    assert.deepEqual(reservationGateBanner({ terms: OPEN, policy: scheduled }, "ja"), {
      kind: "notice",
      label: "Add a card.",
    });
  });
});

test("policyLabel picks the reader's language, else English", () => {
  assert.equal(policyLabel(NOTICE_LABELS, "fr"), "Ajoutez une carte.");
  assert.equal(policyLabel(NOTICE_LABELS, "pt"), "Add a card.");
});

test("only the owner and a platform admin get the billing button", () => {
  assert.equal(canManageBilling("owner"), true);
  assert.equal(canManageBilling("platform_admin"), true);
  assert.equal(canManageBilling("member"), false);
  assert.equal(canManageBilling(undefined), false);
});

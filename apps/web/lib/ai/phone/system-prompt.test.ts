import assert from "node:assert/strict";
import { test } from "node:test";

import type { DeliverySettings } from "@louez/types";
import { getDeliveryAvailability } from "@louez/utils";

import { formatCatalogLine } from "@/lib/ai/product-guidance";

import { buildPhoneSystemPrompt, type PhonePromptParams } from "./system-prompt";

// The phone assistant books a pickup at the store. It reads each product's
// own handover in the catalog, so it never refuses a pickup a product allows,
// nor books one a product refuses.

const BREST = { latitude: "48.3904000", longitude: "-4.4861000" };
const delivering = (
  mode: DeliverySettings["mode"],
  place: { latitude: string | null; longitude: string | null } = BREST,
) =>
  getDeliveryAvailability(
    {
      enabled: true,
      mode,
      pricePerKm: 1,
      minimumFee: 5,
      maximumDistance: null,
      freeDeliveryThreshold: null,
    },
    place,
  );

/** The catalog of a store: a trailer picked up only, a stage delivered only, chairs left to the caller, a tent that follows the store. */
const catalogOf = (
  mode: DeliverySettings["mode"],
  place: { latitude: string | null; longitude: string | null } = BREST,
) =>
  [
    {
      id: "trailer",
      name: "Trailer",
      description: "Two axles",
      deliveryMode: "pickup_only" as const,
    },
    { id: "stage", name: "Stage", description: null, deliveryMode: "delivery_only" as const },
    { id: "chairs", name: "Chairs", description: null, deliveryMode: "optional" as const },
    { id: "tent", name: "Tent", description: null, deliveryMode: "inherit" as const },
  ]
    .map((row) => formatCatalogLine(row, delivering(mode, place)))
    .join("\n");
const catalog = catalogOf("optional");

const prompt = (overrides: Partial<PhonePromptParams>) =>
  buildPhoneSystemPrompt({
    storeName: "Atelier",
    storeDescription: null,
    language: "en",
    currency: "EUR",
    canTakeReservations: true,
    answerMode: "always",
    storeEmail: null,
    storePhone: null,
    storeAddress: "12 quai de la Douane, Brest",
    businessHours: null,
    timezone: "Europe/Paris",
    deliveryEnabled: true,
    deliveryMode: "optional",
    pickupLocations: [],
    catalog,
    collectedFacts: null,
    storeContext: null,
    productGuidance: null,
    today: "2030-06-01",
    ...overrides,
  });

test("the catalog marks a product's own handover, and nothing on one handed over as the store's are", () => {
  assert.deepEqual(catalog.split("\n"), [
    '- "Trailer" (id: trailer) [pickup only]: Two axles',
    '- "Stage" (id: stage) [delivery required]',
    '- "Chairs" (id: chairs)',
    '- "Tent" (id: tent)',
  ]);
  // Where the store delivers every booking, a product left to the caller is marked.
  assert.equal(
    catalogOf("required").split("\n")[2],
    '- "Chairs" (id: chairs) [pickup or delivery]',
  );
});

test("in a store that delivers every booking, its pickup-only products are still picked up", () => {
  for (const deliveryMode of ["required", "included"] as const) {
    const text = prompt({ deliveryMode, catalog: catalogOf(deliveryMode) });
    assert.match(text, /collected from the customer.*except for products marked \[pickup only\]/);
    assert.match(text, /book only products marked \[pickup only\] or \[pickup or delivery\]/);
    assert.match(text, /- "Chairs" \(id: chairs\) \[pickup or delivery\]/);
    assert.match(text, /\[pickup only\] is picked up and returned at the store, never delivered/);
  }
});

test("in a store that delivers on demand, a product that must be delivered is never booked by phone", () => {
  const text = prompt({ deliveryMode: "optional" });
  assert.match(text, /never book a product marked \[delivery required\]\./);
  assert.doesNotMatch(text, /book only products marked \[pickup only\]/);
});

test("a product left to the caller in a store that cannot deliver is marked picked up only", () => {
  const noCoordinates = catalogOf("required", { latitude: null, longitude: null });
  assert.equal(noCoordinates.split("\n")[2], '- "Chairs" (id: chairs) [pickup only]');
  assert.match(
    prompt({ deliveryMode: "required", catalog: noCoordinates }),
    /book only products marked \[pickup only\]/,
  );
});

test("a product found with list_products is read with the catalog's marks", () => {
  assert.match(
    prompt({}),
    /list_products.*"handover" field gives the same marks: "pickup only", "delivery required" or "pickup or delivery"/,
  );
});

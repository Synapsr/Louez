import assert from "node:assert/strict";
import { test } from "node:test";

import { formatCatalogLine } from "@/lib/ai/product-guidance";

import { buildPhoneSystemPrompt, type PhonePromptParams } from "./system-prompt";

// The phone assistant books a pickup at the store. It reads each product's
// own handover in the catalog, so it never refuses a pickup a product allows,
// nor books one a product refuses.

const catalog = [
  formatCatalogLine({
    id: "trailer",
    name: "Trailer",
    description: "Two axles",
    deliveryMode: "pickup_only",
  }),
  formatCatalogLine({
    id: "stage",
    name: "Stage",
    description: null,
    deliveryMode: "delivery_only",
  }),
  formatCatalogLine({ id: "tent", name: "Tent", description: null, deliveryMode: "inherit" }),
].join("\n");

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

test("the catalog marks a product's own handover, and nothing on one that follows the store", () => {
  assert.equal(catalog.split("\n")[0], '- "Trailer" (id: trailer) [pickup only]: Two axles');
  assert.equal(catalog.split("\n")[1], '- "Stage" (id: stage) [delivery required]');
  assert.equal(catalog.split("\n")[2], '- "Tent" (id: tent)');
});

test("in a store that delivers every booking, its pickup-only products are still picked up", () => {
  for (const deliveryMode of ["required", "included"]) {
    const text = prompt({ deliveryMode });
    assert.match(text, /collected from the customer.*except for products marked \[pickup only\]/);
    assert.match(text, /book only products marked \[pickup only\]/);
    assert.match(text, /\[pickup only\] is picked up and returned at the store, never delivered/);
  }
});

test("in a store that delivers on demand, a product that must be delivered is never booked by phone", () => {
  const text = prompt({ deliveryMode: "optional" });
  assert.match(text, /never book a product marked \[delivery required\]\./);
  assert.doesNotMatch(text, /book only products marked \[pickup only\]/);
});

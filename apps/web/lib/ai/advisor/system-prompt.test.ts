import assert from "node:assert/strict";
import { test } from "node:test";

import { buildAdvisorSystemPrompt } from "./system-prompt";

// The storefront advisor reads each product's handover from its tools: a
// product whose delivery is unavailable is never put in the cart.

test("the advisor never puts a product whose delivery is unavailable in the cart", () => {
  const text = buildAdvisorSystemPrompt({
    storeName: "Atelier",
    storeDescription: null,
    settings: { enabled: true, mode: "optional", storeContext: "" },
    cartSummary: null,
    productGuidance: null,
    locale: "en",
    currency: "EUR",
    timezone: "Europe/Paris",
  });
  assert.match(
    text,
    /"handover" \(list_products, get_product\).*"pickup only", "delivery required", "pickup or delivery", or "delivery unavailable"/,
  );
  assert.match(text, /"delivery unavailable".*never add it to the cart/);
  assert.match(text, /cannot share one reservation/);
});

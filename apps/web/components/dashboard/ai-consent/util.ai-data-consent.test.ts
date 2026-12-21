import assert from "node:assert/strict";
import { test } from "node:test";

import { aiDataConsentNeeded, aiDataConsentStateOf } from "./util.ai-data-consent";

const at = "2026-12-20T10:00:00.000Z";

test("each offered feature carries its provider and whether the user agreed to it", () => {
  const state = aiDataConsentStateOf(
    { assistant: { provider: "anthropic", grantedAt: at } },
    { assistant: "anthropic", "product-images": "openai" },
  );
  assert.deepEqual(state, {
    assistant: { provider: "anthropic", granted: true },
    "product-images": { provider: "openai", granted: false },
  });
});

test("a consent given for another provider asks again; a feature not set up is left out", () => {
  const state = aiDataConsentStateOf(
    { assistant: { provider: "openai", grantedAt: at } },
    { assistant: "google", "product-images": null },
  );
  assert.deepEqual(state, { assistant: { provider: "google", granted: false } });
});

test("only the app waits, and only for a feature it offers without a consent", () => {
  const features = { assistant: { provider: "google" as const, granted: false } };
  assert.equal(aiDataConsentNeeded(true, features, "assistant"), true);
  assert.equal(aiDataConsentNeeded(false, features, "assistant"), false);
  assert.equal(aiDataConsentNeeded(true, features, "product-images"), false);
});

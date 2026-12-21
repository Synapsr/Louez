import assert from "node:assert/strict";
import { test } from "node:test";

import { hasAiDataConsent, parseAiDataConsents } from "./ai-data-consent";

const at = "2026-12-20T10:00:00.000Z";

test("a never-touched column, or a retired feature or provider, reads as no consent", () => {
  assert.deepEqual(parseAiDataConsents(null), {});
  assert.deepEqual(parseAiDataConsents(["assistant"]), {});
  assert.deepEqual(
    parseAiDataConsents({
      assistant: { provider: "mistral", grantedAt: at },
      retired: { provider: "openai", grantedAt: at },
      "product-images": { provider: "openai", grantedAt: at },
    }),
    { "product-images": { provider: "openai", grantedAt: at } },
  );
});

test("a consent holds for the provider it named only", () => {
  const consents = parseAiDataConsents({ assistant: { provider: "anthropic", grantedAt: at } });
  assert.equal(hasAiDataConsent(consents, "assistant", "anthropic"), true);
  assert.equal(hasAiDataConsent(consents, "assistant", "openai"), false);
  assert.equal(hasAiDataConsent(consents, "product-images", "openai"), false);
});

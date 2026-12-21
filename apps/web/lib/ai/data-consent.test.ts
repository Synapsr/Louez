import assert from "node:assert/strict";
import { before, mock, test } from "node:test";

import type { AiDataConsents } from "@louez/api/contracts/ai-data-consent";

// The server's own check: a request from the Louez app reaches an AI provider
// only with the user's consent for that provider; a browser is not asked.

const env: { AI_PROVIDER?: string } = { AI_PROVIDER: "anthropic" };
mock.module("@/env", { namedExports: { env } });
mock.module("@louez/db", { namedExports: { db: {}, users: {} } });

let aiDataConsentMissing: typeof import("./data-consent").aiDataConsentMissing;
let aiDataProviderOf: typeof import("./data-consent").aiDataProviderOf;
before(async () => {
  ({ aiDataConsentMissing, aiDataProviderOf } = await import("./data-consent"));
});

const APP = "Mozilla/5.0 (iPhone) LouezApp/1.0.0 (ios; protocol 1)";
const from = (userAgent: string) =>
  new Request("https://app.example.com/api/chat", { headers: { "user-agent": userAgent } });
const holding = (consents: AiDataConsents) => async () => consents;
const at = "2026-12-20T10:00:00.000Z";

test("the app without a consent is refused; with one for this provider, let through", async () => {
  assert.equal(await aiDataConsentMissing(from(APP), "u1", "assistant", holding({})), true);
  assert.equal(
    await aiDataConsentMissing(
      from(APP),
      "u1",
      "assistant",
      holding({ assistant: { provider: "anthropic", grantedAt: at } }),
    ),
    false,
  );
});

test("a consent given for another provider no longer holds", async () => {
  const consents = holding({ assistant: { provider: "openai", grantedAt: at } });
  assert.equal(await aiDataConsentMissing(from(APP), "u1", "assistant", consents), true);
});

test("the photos go to OpenAI, whatever the assistant's provider", async () => {
  assert.equal(aiDataProviderOf("product-images"), "openai");
  const consents = holding({ "product-images": { provider: "openai", grantedAt: at } });
  assert.equal(await aiDataConsentMissing(from(APP), "u1", "product-images", consents), false);
});

test("a browser is not asked, and its consents are not even read", async () => {
  let read = 0;
  const reading = async () => {
    read++;
    return {};
  };
  assert.equal(
    await aiDataConsentMissing(from("Mozilla/5.0 (Macintosh)"), "u1", "assistant", reading),
    false,
  );
  assert.equal(read, 0);
});

import assert from "node:assert/strict";
import { before, test } from "node:test";

// The model a report names, read from the instance's configuration. The app's
// env is read once, when it is first imported: it is set before.
Object.assign(process.env, {
  AI_PROVIDER: "anthropic",
  AI_API_KEY: "test-key",
  AI_MODEL: "chat-model",
  AI_ADVISOR_MODEL: "advisor-model",
  AI_IMAGE_OPENAI_API_KEY: "image-key",
  AI_IMAGE_MODEL: "image-model",
  AI_IMAGE_BACKGROUND_REMOVAL_URL: "http://rembg.test:7000",
  VOICE_RELAY_WS_URL: "wss://relay.test/",
  VOICE_RELAY_SIGNING_SECRET: "s".repeat(32),
  AI_PHONE_LIVE_MODEL: "live-model",
  AI_PHONE_BACKEND_MODEL: "backend-model",
});

let aiModelOf: typeof import("./content-report-model").aiModelOf;
before(async () => {
  ({ aiModelOf } = await import("./content-report-model"));
});

test("an answer names its assistant's model, the advisor's own for the advisor", () => {
  assert.equal(aiModelOf({ surface: "assistant_chat" }), "anthropic/chat-model");
  assert.equal(aiModelOf({ surface: "advisor_test" }), "anthropic/advisor-model");
  assert.equal(
    aiModelOf({ surface: "advisor_conversation", channel: "web" }),
    "anthropic/advisor-model",
  );
});

test("a call names the voice relay's models, an unknown conversation none", () => {
  assert.equal(
    aiModelOf({ surface: "advisor_conversation", channel: "phone" }),
    "live-model (voice), backend-model (tools)",
  );
  assert.equal(aiModelOf({ surface: "advisor_conversation", channel: null }), null);
});

test("a cut-out photo names rembg, never the enhancement's provider", () => {
  assert.equal(aiModelOf({ surface: "product_photo", operation: "remove-background" }), "rembg");
  assert.equal(
    aiModelOf({ surface: "product_photo", operation: "enhance" }),
    "openai/image-model, then rembg",
  );
});

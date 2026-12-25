import assert from "node:assert/strict";
import { test } from "node:test";

import { PAYMENT_PROCESSORS } from "./index";
import { credentialHint, isProcessorKey, PROCESSOR_KEYS, PROCESSOR_MANIFESTS } from "./manifests";

test("each processor is under its own key, with one secret at least", () => {
  assert.deepEqual([...PROCESSOR_KEYS], Object.keys(PROCESSOR_MANIFESTS));
  for (const key of PROCESSOR_KEYS) {
    const { manifest } = PAYMENT_PROCESSORS[key];
    assert.equal(manifest, PROCESSOR_MANIFESTS[key]);
    assert.equal(manifest.key, key);
    assert.ok(manifest.credentials.some(({ secret }) => secret));
    assert.ok(manifest.means.length > 0);
    assert.equal(new URL(manifest.signUpUrl).protocol, "https:");
    for (const code of manifest.wholeUnits ?? []) assert.ok(manifest.currencies.has(code));
    for (const code of manifest.currencies) assert.match(code, /^[A-Z]{3}$/);
    for (const code of manifest.countries) assert.match(code, /^[A-Z]{2}$/);
  }
  assert.ok(!isProcessorKey("louez"));
  assert.ok(!isProcessorKey(null));
});

test("a saved key shows its kind and its last four characters, no more", () => {
  const { stripe, mollie, razorpay } = PROCESSOR_MANIFESTS;
  assert.equal(credentialHint(stripe, { apiKey: "rk_live_51AbCdEfGhIjKlMnOp" }), "rk_live_…MnOp");
  assert.equal(credentialHint(mollie, { apiKey: "test_dHar4XY7LxsDOtmnkVtj" }), "test_…kVtj");
  assert.equal(
    credentialHint(razorpay, { keyId: "rzp_live_AbCdEfGh1234", keySecret: "s3cr3ts3cr3ts3cr" }),
    "rzp_live_…1234",
  );
});

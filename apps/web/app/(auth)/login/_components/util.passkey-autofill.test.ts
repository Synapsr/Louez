import assert from "node:assert/strict";
import { test } from "node:test";

import { classifyPasskeyAutofillResult } from "./util.passkey-autofill";

const classify = (code: string | null, succeeded = false) =>
  classifyPasskeyAutofillResult({ succeeded, code });

test("a verified passkey signs in", () => {
  assert.deepEqual(classify(null, true), { kind: "success" });
});

test("a ceremony another one took over says nothing", () => {
  assert.deepEqual(classify("ERROR_CEREMONY_ABORTED"), { kind: "silent" });
});

test("a browser without autofill, or a failed verify request, says nothing and does not retry", () => {
  assert.deepEqual(classify("AUTH_CANCELLED"), { kind: "silent" });
});

test("a dismissed or timed-out sheet is offered again, silently", () => {
  assert.deepEqual(classify("ERROR_PASSTHROUGH_SEE_CAUSE_PROPERTY"), { kind: "retrySilent" });
});

test("a host the passkeys are not configured for says nothing", () => {
  assert.deepEqual(classify("ERROR_INVALID_DOMAIN"), { kind: "silent" });
  assert.deepEqual(classify("ERROR_INVALID_RP_ID"), { kind: "silent" });
});

test("the rate limit is never retried", () => {
  assert.deepEqual(classify("TOO_MANY_REQUESTS"), { kind: "silent" });
});

test("a failed options request says nothing", () => {
  assert.deepEqual(classify(null), { kind: "silent" });
});

test("a passkey deleted on the server says so", () => {
  assert.deepEqual(classify("PASSKEY_NOT_FOUND"), { kind: "visible", errorKey: "errors.notFound" });
});

test("an expired or overwritten challenge asks to try again", () => {
  assert.deepEqual(classify("CHALLENGE_NOT_FOUND"), {
    kind: "visible",
    errorKey: "errors.cancelled",
  });
});

test("any other refusal is a failure", () => {
  assert.deepEqual(classify("PASSKEY_USER_VERIFICATION_REQUIRED"), {
    kind: "visible",
    errorKey: "errors.failed",
  });
  // A bad signature or counter, or missing user verification: not a cancellation.
  assert.deepEqual(classify("AUTHENTICATION_FAILED"), {
    kind: "visible",
    errorKey: "errors.failed",
  });
});

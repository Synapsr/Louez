import assert from "node:assert/strict";
import { afterEach, describe, test } from "node:test";

import { ORPCError } from "@orpc/client";
import { z } from "zod";

import { UNKNOWN_PROCEDURE_CODE } from "@/lib/app-version/unknown-procedure";

import { resolveOnboardingErrorKey } from "./util.onboarding-error-key";

// What `onboarding_error_shown` records as its cause: a key, a code or a kind
// of failure, never a message, which could carry what the user typed.

const TYPED = "Jane Doe jane@example.com +33 6 12 34 56 78";

const setOnline = (onLine: boolean) =>
  Object.defineProperty(globalThis, "navigator", {
    value: { onLine },
    configurable: true,
    writable: true,
  });

describe("the onboarding error's cause", () => {
  afterEach(() => setOnline(true));

  test("an API error's translation key comes first", () => {
    const taken = new ORPCError("CONFLICT", {
      message: `The web address "${TYPED}" is taken.`,
      data: { code: "STORE_SLUG_TAKEN", i18nKey: "errors.slugTaken" },
    });
    assert.equal(resolveOnboardingErrorKey(taken), "errors.slugTaken");
    // An older procedure's key in its message.
    const older = new ORPCError("NOT_FOUND", { message: "errors.storeNotFound" });
    assert.equal(resolveOnboardingErrorKey(older), "errors.storeNotFound");
  });

  test("an API error without a key gives its stable code", () => {
    const limit = new ORPCError("TOO_MANY_REQUESTS", {
      message: `This account created 5 stores for ${TYPED}.`,
      data: { code: "STORE_CREATION_LIMIT" },
    });
    assert.equal(resolveOnboardingErrorKey(limit), "STORE_CREATION_LIMIT");
  });

  test("an oRPC error of no code of ours gives oRPC's", () => {
    for (const code of ["BAD_REQUEST", "UNAUTHORIZED", "INTERNAL_SERVER_ERROR", "BAD_GATEWAY"]) {
      assert.equal(
        resolveOnboardingErrorKey(new ORPCError(code, { message: TYPED })),
        `orpc.${code}`,
      );
    }
  });

  test("an older build than the server's is named so", () => {
    const unknownProcedure = new ORPCError("NOT_FOUND", {
      message: "This version of Louez has no such procedure.",
      data: { code: UNKNOWN_PROCEDURE_CODE },
    });
    assert.equal(resolveOnboardingErrorKey(unknownProcedure), "stale_build");
    const refusedInput = new ORPCError("BAD_REQUEST", { message: "Input validation failed" });
    assert.equal(resolveOnboardingErrorKey(refusedInput), "stale_build");
    const chunk = Object.assign(new Error("Loading chunk 42 failed."), { name: "ChunkLoadError" });
    assert.equal(resolveOnboardingErrorKey(chunk), "stale_build");
  });

  test("a request that never reached the server is a network error, or a timeout", () => {
    for (const message of [
      "Failed to fetch",
      "NetworkError when attempting to fetch resource.",
      "Load failed",
    ]) {
      assert.equal(resolveOnboardingErrorKey(new TypeError(message)), "network_error");
    }
    assert.equal(
      resolveOnboardingErrorKey(new DOMException("The operation timed out.", "TimeoutError")),
      "timeout",
    );
    assert.equal(
      resolveOnboardingErrorKey(new DOMException("The operation was aborted.", "AbortError")),
      "timeout",
    );
    // A bug is not a network error while online, but anything is offline.
    assert.equal(resolveOnboardingErrorKey(new TypeError("x is undefined")), "unknown");
    setOnline(false);
    assert.equal(resolveOnboardingErrorKey(new Error(TYPED)), "network_error");
  });

  test("a message that is exactly a translation key is kept", () => {
    assert.equal(resolveOnboardingErrorKey(new Error("errors.invalidData")), "errors.invalidData");
    for (const message of [
      `errors.slugTaken ${TYPED}`,
      "errors.",
      "errors.slug/taken",
      "Errors.slugTaken",
    ]) {
      assert.equal(resolveOnboardingErrorKey(new Error(message)), "unknown", message);
    }
  });

  test("a schema's refusal is a validation error", () => {
    const refused = z.object({ email: z.email() }).safeParse({ email: TYPED }).error;
    assert.equal(resolveOnboardingErrorKey(refused), "zod_validation");
  });

  test("anything else is unknown, and nothing the user typed ever comes out", () => {
    const errors: unknown[] = [
      new Error(TYPED),
      TYPED,
      { message: TYPED },
      null,
      undefined,
      42,
      new ORPCError("CONFLICT", { message: TYPED, data: { code: TYPED, i18nKey: TYPED } }),
      new ORPCError("CONFLICT", { message: `errors.${TYPED}` }),
      Object.assign(new Error(TYPED), { name: TYPED }),
    ];
    for (const error of errors) {
      const key = resolveOnboardingErrorKey(error);
      assert.match(
        key,
        /^(unknown|errors\.[a-zA-Z0-9_.-]+|orpc\.[A-Z0-9_]+|[A-Z][A-Z0-9_]*)$/,
        String(error),
      );
      assert.ok(!key.includes("jane") && !key.includes("Jane"), key);
    }
    assert.equal(resolveOnboardingErrorKey(new Error(TYPED)), "unknown");
    assert.equal(resolveOnboardingErrorKey(TYPED), "unknown");
  });
});

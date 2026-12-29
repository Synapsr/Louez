import assert from "node:assert/strict";
import { afterEach, describe, test } from "node:test";

import { ORPCError } from "@orpc/client";
import { z } from "zod";

import { UNKNOWN_PROCEDURE_CODE } from "@/lib/app-version/unknown-procedure";
import messages from "@/messages/en.json";

import { resolveOnboardingErrorKey } from "./util.onboarding-error-key";

// What `onboarding_error_shown` records as its cause: a key, a code or a kind
// of failure from closed lists, never a message, nor a key or a code the error
// makes up, which could carry what the user typed.

const TYPED = "Jane Doe jane@example.com +33 6 12 34 56 78";
/** The `errors` messages, as the onboarding's translator knows them. */
const isKnownKey = (key: string) => key in messages.errors;
const resolve = (error: unknown) => resolveOnboardingErrorKey(error, isKnownKey);

const setOnline = (onLine: boolean) =>
  Object.defineProperty(globalThis, "navigator", {
    value: { onLine },
    configurable: true,
    writable: true,
  });

describe("the onboarding error's cause", () => {
  afterEach(() => setOnline(true));

  test("an API error's known translation key comes first", () => {
    const taken = new ORPCError("CONFLICT", {
      message: `The web address "${TYPED}" is taken.`,
      data: { code: "STORE_SLUG_TAKEN", i18nKey: "errors.slugTaken" },
    });
    assert.equal(resolve(taken), "errors.slugTaken");
    // An older procedure's key in its message.
    const older = new ORPCError("NOT_FOUND", { message: "errors.storeNotFound" });
    assert.equal(resolve(older), "errors.storeNotFound");
  });

  test("an API error without a key gives its registered code", () => {
    const limit = new ORPCError("TOO_MANY_REQUESTS", {
      message: `This account created 5 stores for ${TYPED}.`,
      data: { code: "STORE_CREATION_LIMIT" },
    });
    assert.equal(resolve(limit), "STORE_CREATION_LIMIT");
  });

  test("an oRPC error of no code of ours gives oRPC's, input refusals included", () => {
    for (const code of [
      "BAD_REQUEST",
      "UNAUTHORIZED",
      "FORBIDDEN",
      "NOT_FOUND",
      "CONFLICT",
      "PRECONDITION_FAILED",
      "TOO_MANY_REQUESTS",
      "INTERNAL_SERVER_ERROR",
      "BAD_GATEWAY",
      "TIMEOUT",
    ]) {
      assert.equal(resolve(new ORPCError(code, { message: TYPED })), `orpc.${code}`);
    }
    const refusedInput = new ORPCError("BAD_REQUEST", { message: "Input validation failed" });
    assert.equal(resolve(refusedInput), "orpc.BAD_REQUEST");
  });

  test("a procedure the server no longer has, or a chunk of an older build, is a stale build", () => {
    const unknownProcedure = new ORPCError("NOT_FOUND", {
      message: "This version of Louez has no such procedure.",
      data: { code: UNKNOWN_PROCEDURE_CODE },
    });
    assert.equal(resolve(unknownProcedure), "stale_build");
    const chunk = Object.assign(new Error("Loading chunk 42 failed."), { name: "ChunkLoadError" });
    assert.equal(resolve(chunk), "stale_build");
    const action = Object.assign(new Error("Server Action not found."), {
      name: "UnrecognizedActionError",
    });
    assert.equal(resolve(action), "stale_build");
  });

  test("a request that never reached the server is a network error, or a timeout", () => {
    for (const message of [
      "Failed to fetch",
      "NetworkError when attempting to fetch resource.",
      "Load failed",
    ]) {
      assert.equal(resolve(new TypeError(message)), "network_error");
    }
    assert.equal(resolve(new DOMException("The operation timed out.", "TimeoutError")), "timeout");
    assert.equal(resolve(new DOMException("The operation was aborted.", "AbortError")), "timeout");
    // A bug is not a network error while online, but anything is offline.
    assert.equal(resolve(new TypeError("x is undefined")), "unknown");
    setOnline(false);
    assert.equal(resolve(new Error(TYPED)), "network_error");
  });

  test("a message that is a known translation key is kept", () => {
    assert.equal(resolve(new Error("errors.invalidData")), "errors.invalidData");
    // Known to the messages only.
    assert.equal(resolve(new Error("errors.logoutError")), "errors.logoutError");
    for (const message of [
      `errors.slugTaken ${TYPED}`,
      "errors.",
      "errors.slug/taken",
      "Errors.slugTaken",
    ]) {
      assert.equal(resolve(new Error(message)), "unknown", message);
    }
  });

  test("a schema's refusal is a validation error", () => {
    const refused = z.object({ email: z.email() }).safeParse({ email: TYPED }).error;
    assert.equal(resolve(refused), "zod_validation");
  });

  test("a key or a code shaped like ours but on no list is unknown", () => {
    const madeUp: unknown[] = [
      new Error("errors.claire-dupont"),
      new ORPCError("CONFLICT", { message: "errors.claire-dupont" }),
      new ORPCError("CONFLICT", { message: TYPED, data: { i18nKey: "errors.claire-dupont" } }),
      new ORPCError("CONFLICT", { message: TYPED, data: { code: "CLAIRE_DUPONT" } }),
      new ORPCError("CLAIRE_DUPONT", { message: TYPED }),
    ];
    for (const error of madeUp) {
      const key = resolve(error);
      assert.ok(!/claire/i.test(key), key);
    }
    assert.equal(resolve(madeUp[0]), "unknown");
    assert.equal(resolve(madeUp[3]), "orpc.CONFLICT");
    assert.equal(resolve(madeUp[4]), "unknown");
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
      const key = resolve(error);
      assert.match(
        key,
        /^(unknown|errors\.[a-zA-Z0-9_.-]+|orpc\.[A-Z0-9_]+|[A-Z][A-Z0-9_]*)$/,
        String(error),
      );
      assert.ok(!/jane/i.test(key), key);
    }
    assert.equal(resolve(new Error(TYPED)), "unknown");
    assert.equal(resolve(TYPED), "unknown");
  });
});

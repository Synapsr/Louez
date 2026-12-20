import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  forgetPendingSignInCode,
  PENDING_SIGN_IN_CODE_MAX_AGE_MS,
  readPendingSignInCode,
  rememberPendingSignInCode,
} from "./util.pending-sign-in-code";

const memoryStorage = (): Storage => {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => Array.from(values.keys())[index] ?? null,
    removeItem: (key) => {
      values.delete(key);
    },
    setItem: (key, value) => {
      values.set(key, value);
    },
  };
};

const refusingStorage = (): Storage => ({
  ...memoryStorage(),
  getItem: () => {
    throw new Error("SecurityError");
  },
  setItem: () => {
    throw new Error("QuotaExceededError");
  },
  removeItem: () => {
    throw new Error("SecurityError");
  },
});

const SENT_AT = 1_800_000_000_000;

describe("pending sign-in code", () => {
  test("gives back the address a code was just sent to", () => {
    const storage = memoryStorage();
    rememberPendingSignInCode(storage, "new@example.com", SENT_AT);

    assert.equal(readPendingSignInCode(storage, SENT_AT + 60_000), "new@example.com");
  });

  test("forgets it once signed in or back on the e-mail step", () => {
    const storage = memoryStorage();
    rememberPendingSignInCode(storage, "new@example.com", SENT_AT);
    forgetPendingSignInCode(storage);

    assert.equal(readPendingSignInCode(storage, SENT_AT), null);
  });

  test("drops a code sent too long ago", () => {
    const storage = memoryStorage();
    rememberPendingSignInCode(storage, "new@example.com", SENT_AT);

    assert.equal(
      readPendingSignInCode(storage, SENT_AT + PENDING_SIGN_IN_CODE_MAX_AGE_MS + 1),
      null,
    );
    assert.equal(storage.length, 0);
  });

  test("ignores a value it did not write", () => {
    const storage = memoryStorage();
    storage.setItem("louez:pending-sign-in-code", "not json");
    assert.equal(readPendingSignInCode(storage, SENT_AT), null);

    storage.setItem("louez:pending-sign-in-code", JSON.stringify({ email: 42, sentAt: SENT_AT }));
    assert.equal(readPendingSignInCode(storage, SENT_AT), null);
  });

  test("a browser without storage simply starts on the e-mail step", () => {
    const storage = refusingStorage();
    assert.doesNotThrow(() => rememberPendingSignInCode(storage, "new@example.com", SENT_AT));
    assert.equal(readPendingSignInCode(storage, SENT_AT), null);
    assert.doesNotThrow(() => forgetPendingSignInCode(storage));
    assert.equal(readPendingSignInCode(null, SENT_AT), null);
  });
});

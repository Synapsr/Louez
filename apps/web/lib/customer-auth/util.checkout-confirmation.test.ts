import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  decodeCheckoutConfirmationPass,
  encodeCheckoutConfirmationPass,
} from "./util.checkout-confirmation";

const SECRET = "test-secret";
const NOW = 1_800_000_000_000;
const pass = {
  storeId: "store_1",
  reservationId: "resa_1",
  email: "zoe.martin@example.com",
  expiresAt: NOW + 60_000,
};

describe("checkout confirmation pass", () => {
  test("reads back the pass it signed", () => {
    const value = encodeCheckoutConfirmationPass(pass, SECRET);
    assert.deepEqual(decodeCheckoutConfirmationPass(value, SECRET, NOW), pass);
  });

  test("refuses an expired pass", () => {
    const value = encodeCheckoutConfirmationPass(pass, SECRET);
    assert.equal(decodeCheckoutConfirmationPass(value, SECRET, pass.expiresAt), null);
  });

  test("refuses another secret's signature", () => {
    const value = encodeCheckoutConfirmationPass(pass, "other-secret");
    assert.equal(decodeCheckoutConfirmationPass(value, SECRET, NOW), null);
  });

  test("refuses a pass edited to name another reservation", () => {
    const [, signature] = encodeCheckoutConfirmationPass(pass, SECRET).split(".");
    const forged = Buffer.from(JSON.stringify({ ...pass, reservationId: "resa_2" })).toString(
      "base64url",
    );
    assert.equal(decodeCheckoutConfirmationPass(`${forged}.${signature}`, SECRET, NOW), null);
  });

  test("refuses missing and malformed values", () => {
    assert.equal(decodeCheckoutConfirmationPass(undefined, SECRET, NOW), null);
    assert.equal(decodeCheckoutConfirmationPass("", SECRET, NOW), null);
    assert.equal(decodeCheckoutConfirmationPass("a.b.c", SECRET, NOW), null);
    const garbage = "not-json";
    const signed = encodeCheckoutConfirmationPass(pass, SECRET).split(".")[1];
    assert.equal(decodeCheckoutConfirmationPass(`${garbage}.${signed}`, SECRET, NOW), null);
  });
});

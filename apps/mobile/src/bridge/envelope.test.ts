import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  MAX_CHUNK_BASE64_LENGTH,
  MAX_ENVELOPE_LENGTH,
  NONCE_PATTERN,
  createBridgeNonce,
  openEnvelope,
} from "./envelope";

const nonce = "0123456789abcdef".repeat(4);
const wrap = (body: string, key = nonce) => JSON.stringify({ louezNonce: key, body });

describe("createBridgeNonce", () => {
  it("makes 64 hex characters from two UUIDs", () => {
    const value = createBridgeNonce(() => "5f0c7a3e-1b2d-4c8e-9f0a-1b2c3d4e5f60");
    assert.ok(value && NONCE_PATTERN.test(value));
  });

  it("gives no nonce when the source fails", () => {
    assert.equal(
      createBridgeNonce(() => "x"),
      null,
    );
    assert.equal(
      createBridgeNonce(() => {
        throw new Error("no entropy");
      }),
      null,
    );
  });
});

describe("openEnvelope", () => {
  it("returns the body of an envelope with the right nonce", () => {
    assert.equal(openEnvelope(wrap('{"a":1}'), nonce), '{"a":1}');
  });

  it("refuses another nonce, a malformed or oversized envelope", () => {
    assert.equal(openEnvelope(wrap("x", "f".repeat(64)), nonce), null);
    assert.equal(openEnvelope(JSON.stringify({ body: "x", louezNonce: nonce }), nonce), null);
    assert.equal(openEnvelope(`${wrap("x").slice(0, -1)}`, nonce), null);
    assert.equal(openEnvelope('{"louezNonce":"' + nonce + '","body":1}', nonce), null);
    assert.equal(openEnvelope(42, nonce), null);
    assert.equal(openEnvelope(wrap("x"), "short"), null);
    assert.equal(openEnvelope(wrap("x".repeat(MAX_ENVELOPE_LENGTH)), nonce), null);
  });

  it("fits a whole file chunk", () => {
    const chunk = JSON.stringify({
      channel: "louez",
      id: "req-1",
      type: "file.chunk.append",
      params: { transferId: "0".repeat(32), index: 0, data: "A".repeat(MAX_CHUNK_BASE64_LENGTH) },
    });
    assert.ok(wrap(chunk).length < MAX_ENVELOPE_LENGTH);
    assert.equal(openEnvelope(wrap(chunk), nonce), chunk);
  });
});

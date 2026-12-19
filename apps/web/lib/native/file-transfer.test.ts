import assert from "node:assert/strict";
import { test } from "node:test";

import { bytesToBase64, chunkRanges, normalizeMimeType } from "./file-transfer";

test("bytes become base64, large ones too", () => {
  assert.equal(bytesToBase64(new TextEncoder().encode("Louez")), "TG91ZXo=");
  const large = new Uint8Array(200_000).fill(65);
  assert.equal(bytesToBase64(large), Buffer.from(large).toString("base64"));
});

test("a file is cut in pieces of at most the chunk size, the last one shorter", () => {
  assert.deepEqual(chunkRanges(10, 4), [
    { index: 0, start: 0, end: 4 },
    { index: 1, start: 4, end: 8 },
    { index: 2, start: 8, end: 10 },
  ]);
  assert.deepEqual(chunkRanges(0, 4), []);
  assert.equal(chunkRanges(512 * 1024).length, 1);
});

test("media types lose their parameters, unknown ones become a byte stream", () => {
  assert.equal(normalizeMimeType("text/csv; charset=utf-8"), "text/csv");
  assert.equal(normalizeMimeType("Application/PDF"), "application/pdf");
  assert.equal(normalizeMimeType(""), "application/octet-stream");
  assert.equal(normalizeMimeType(null), "application/octet-stream");
});

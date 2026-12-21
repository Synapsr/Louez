import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { LOUEZ_NATIVE_FILE_CHUNK_BYTES } from "./protocol";
import { TransferBook } from "./transfers";

const PDF = Buffer.from("%PDF-1.7\nhello").toString("base64");
const MORE = Buffer.from(" world").toString("base64");
const PDF_BYTES = Buffer.from("%PDF-1.7\nhello world").byteLength;

function book(options: { now?: () => number; maxConcurrent?: number } = {}) {
  let next = 0;
  return new TransferBook({
    createId: () => (next++).toString(16).padStart(32, "0"),
    ...options,
  });
}

function started(transfers: TransferBook, owner = "tab-1", totalBytes = PDF_BYTES) {
  const result = transfers.start(owner, {
    filename: "Contrat R-12",
    mimeType: "Application/PDF",
    totalBytes,
  });
  assert.ok(result.ok);
  return result.transfer;
}

describe("TransferBook", () => {
  it("receives a file piece by piece, in order, then completes", () => {
    const transfers = book();
    const transfer = started(transfers);
    assert.equal(transfer.filename, "Contrat R-12.pdf");
    assert.equal(transfer.mimeType, "application/pdf");

    const first = transfers.takeChunk("tab-1", { transferId: transfer.id, index: 0, data: PDF });
    assert.ok(first.ok);
    assert.equal(Buffer.from(first.bytes).toString(), "%PDF-1.7\nhello");
    assert.equal(transfers.complete("tab-1", transfer.id).ok, false);
    transfers.written(transfer.id, first.bytes.byteLength);

    const second = transfers.takeChunk("tab-1", { transferId: transfer.id, index: 1, data: MORE });
    assert.ok(second.ok);
    transfers.written(transfer.id, second.bytes.byteLength);

    const done = transfers.complete("tab-1", transfer.id);
    assert.ok(done.ok);
    assert.equal(done.transfer.receivedBytes, PDF_BYTES);
  });

  it("belongs to the WebView that started it", () => {
    const transfers = book();
    const transfer = started(transfers);
    const other = transfers.takeChunk("tab-2", { transferId: transfer.id, index: 0, data: PDF });
    assert.equal(other.ok, false);
    assert.equal(transfers.get("tab-2", transfer.id), null);
  });

  it("refuses pieces out of order, or while the previous one is written", () => {
    const transfers = book();
    const transfer = started(transfers);
    assert.equal(
      transfers.takeChunk("tab-1", { transferId: transfer.id, index: 1, data: MORE }).ok,
      false,
    );
    assert.ok(transfers.takeChunk("tab-1", { transferId: transfer.id, index: 0, data: PDF }).ok);
    assert.equal(
      transfers.takeChunk("tab-1", { transferId: transfer.id, index: 1, data: MORE }).ok,
      false,
    );
  });

  it("refuses more bytes than announced", () => {
    const transfers = book();
    const transfer = started(transfers, "tab-1", 4);
    const result = transfers.takeChunk("tab-1", { transferId: transfer.id, index: 0, data: PDF });
    assert.equal(result.ok, false);
    assert.equal(result.ok === false && result.code, "too_large");
  });

  it("refuses a piece larger than the contract's piece size", () => {
    const transfers = book();
    const transfer = started(transfers, "tab-1", LOUEZ_NATIVE_FILE_CHUNK_BYTES * 2);
    const big = Buffer.concat([
      Buffer.from("%PDF-"),
      Buffer.alloc(LOUEZ_NATIVE_FILE_CHUNK_BYTES),
    ]).toString("base64");
    assert.equal(
      transfers.takeChunk("tab-1", { transferId: transfer.id, index: 0, data: big }).ok,
      false,
    );
  });

  it("checks the first bytes against the declared type", () => {
    const transfers = book();
    const transfer = started(transfers);
    const html = Buffer.from("<html><script>").toString("base64");
    const result = transfers.takeChunk("tab-1", { transferId: transfer.id, index: 0, data: html });
    assert.equal(result.ok, false);
  });

  it("limits transfers running at once", () => {
    const transfers = book({ maxConcurrent: 2 });
    started(transfers);
    started(transfers);
    assert.equal(
      transfers.start("tab-1", { filename: "a", mimeType: "application/pdf", totalBytes: 10 }).ok,
      false,
    );
  });

  it("frees a slot as soon as a file is taken to be shown, so a fifth file still goes", () => {
    const transfers = book();
    for (let round = 0; round < 6; round++) {
      const transfer = started(transfers);
      const piece = transfers.takeChunk("tab-1", { transferId: transfer.id, index: 0, data: PDF });
      assert.ok(piece.ok, `round ${round}`);
      transfers.written(transfer.id, piece.bytes.byteLength);
      const more = transfers.takeChunk("tab-1", { transferId: transfer.id, index: 1, data: MORE });
      assert.ok(more.ok);
      transfers.written(transfer.id, more.bytes.byteLength);
      const consumed = transfers.consume("tab-1", transfer.id);
      assert.ok(consumed.ok, `round ${round}`);
      assert.equal(consumed.transfer.id, transfer.id);
      // Taken once: the book no longer knows it.
      assert.equal(transfers.consume("tab-1", transfer.id).ok, false);
      assert.equal(transfers.get("tab-1", transfer.id), null);
    }
  });

  it("records when it started, and whether a touch came just before", () => {
    const transfers = book({ now: () => 42 });
    const plain = started(transfers);
    assert.equal(plain.startedAt, 42);
    assert.equal(plain.afterTouch, false);
    const touched = transfers.start(
      "tab-1",
      { filename: "a", mimeType: "application/pdf", totalBytes: 10 },
      { afterTouch: true },
    );
    assert.ok(touched.ok && touched.transfer.afterTouch);
  });

  it("only gives a complete transfer of its own WebView", () => {
    const transfers = book();
    const transfer = started(transfers);
    assert.equal(transfers.consume("tab-1", transfer.id).ok, false);
    assert.equal(transfers.consume("tab-2", transfer.id).ok, false);
    assert.ok(transfers.get("tab-1", transfer.id));
  });

  it("drops every transfer at once", () => {
    const transfers = book();
    started(transfers, "tab-1");
    started(transfers, "tab-2");
    assert.equal(transfers.removeAll().length, 2);
    assert.ok(started(transfers));
  });

  it("drops the transfers of a WebView, and the ones left too long", () => {
    let now = 0;
    const transfers = book({ now: () => now });
    const a = started(transfers, "tab-1");
    started(transfers, "tab-2");
    assert.deepEqual(
      transfers.removeOwner("tab-2").map((t) => t.owner),
      ["tab-2"],
    );
    now = 10 * 60_000;
    assert.deepEqual(
      transfers.removeExpired().map((t) => t.id),
      [a.id],
    );
    assert.equal(transfers.get("tab-1", a.id), null);
  });
});

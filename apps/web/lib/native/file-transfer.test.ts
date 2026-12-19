import assert from "node:assert/strict";
import { before, beforeEach, mock, test } from "node:test";

import * as realBridge from "@/lib/native/bridge";
import { LOUEZ_NATIVE_FILE_CHUNK_BYTES } from "@/lib/native/protocol";

type Answer = (params: Record<string, unknown>) => unknown;

/** The app's answers, by request type; a request without one is refused. */
let answers: Record<string, Answer> = {};
let sent: Array<{ type: string; params: Record<string, unknown> }> = [];

mock.module("@/lib/native/bridge", {
  namedExports: {
    ...realBridge,
    supportsNativeRequest: () => true,
    nativeRequest: async (type: string, params: Record<string, unknown>) => {
      sent.push({ type, params });
      const answer = answers[type];
      if (!answer) throw new realBridge.NativeBridgeError("unavailable", `${type}: no answer`);
      return answer(params);
    },
  },
});

let fileTransfer: typeof import("./file-transfer");
let printDocument: typeof import("./capabilities").printDocument;
before(async () => {
  fileTransfer = await import("./file-transfer");
  ({ printDocument } = await import("./capabilities"));
});

beforeEach(() => {
  sent = [];
  answers = {};
});

/** An app that writes every piece it gets and counts them all. */
function honestApp() {
  let received = 0;
  answers["file.chunk.start"] = () => {
    received = 0;
    return { transferId: "transfer-1" };
  };
  answers["file.chunk.append"] = ({ data }) => {
    received += Buffer.from(String(data), "base64").byteLength;
    return { receivedBytes: received };
  };
  answers["file.chunk.abort"] = () => null;
}

/** Two pieces: a full one, then 10 bytes. */
const twoPieces = () => new Blob([new Uint8Array(LOUEZ_NATIVE_FILE_CHUNK_BYTES + 10).fill(7)]);

const sentTypes = () => sent.map(({ type }) => type);

test("bytes become base64, large ones too", () => {
  assert.equal(fileTransfer.bytesToBase64(new TextEncoder().encode("Louez")), "TG91ZXo=");
  const large = new Uint8Array(200_000).fill(65);
  assert.equal(fileTransfer.bytesToBase64(large), Buffer.from(large).toString("base64"));
});

test("a file is cut in pieces of at most the chunk size, the last one shorter", () => {
  assert.deepEqual(fileTransfer.chunkRanges(10, 4), [
    { index: 0, start: 0, end: 4 },
    { index: 1, start: 4, end: 8 },
    { index: 2, start: 8, end: 10 },
  ]);
  assert.deepEqual(fileTransfer.chunkRanges(0, 4), []);
  assert.equal(fileTransfer.chunkRanges(512 * 1024).length, 1);
});

test("media types lose their parameters, unknown ones become a byte stream", () => {
  assert.equal(fileTransfer.normalizeMimeType("text/csv; charset=utf-8"), "text/csv");
  assert.equal(fileTransfer.normalizeMimeType("Application/PDF"), "application/pdf");
  assert.equal(fileTransfer.normalizeMimeType(""), "application/octet-stream");
  assert.equal(fileTransfer.normalizeMimeType(null), "application/octet-stream");
});

test("a transfer the app counted in full goes through", async () => {
  honestApp();
  assert.equal(await fileTransfer.transferFileToApp(twoPieces(), "statement.csv"), "transfer-1");
  assert.deepEqual(sentTypes(), ["file.chunk.start", "file.chunk.append", "file.chunk.append"]);
});

test("a transfer stops when the app's count of bytes is not the page's", async () => {
  honestApp();
  // The app counts each piece alone, not the bytes it holds so far.
  answers["file.chunk.append"] = ({ data }) => ({
    receivedBytes: Buffer.from(String(data), "base64").byteLength,
  });
  await assert.rejects(fileTransfer.transferFileToApp(twoPieces(), "statement.csv"), {
    name: "NativeBridgeError",
    code: "failed",
  });
  assert.deepEqual(sentTypes(), [
    "file.chunk.start",
    "file.chunk.append",
    "file.chunk.append",
    "file.chunk.abort",
  ]);
});

test("a file the app could not open is a failure, not a success", async () => {
  honestApp();
  answers["file.open"] = () => ({ opened: false });
  await assert.rejects(fileTransfer.openFileInApp(twoPieces(), "qr.png", "share"), {
    name: "NativeBridgeError",
    code: "failed",
  });

  answers["file.open"] = () => ({ opened: true });
  await fileTransfer.openFileInApp(twoPieces(), "qr.png", "share");
});

test("a print the app could not make reaches the caller; a closed sheet does not", async () => {
  honestApp();
  const pdf = new Blob([new Uint8Array(10)], { type: "application/pdf" });

  answers.print = () => {
    throw new realBridge.NativeBridgeError("failed", "No printer");
  };
  await assert.rejects(printDocument({ pdf, title: "Sheet" }), { code: "failed" });

  answers.print = () => {
    throw new realBridge.NativeBridgeError("cancelled", "Closed");
  };
  await printDocument({ pdf, title: "Sheet" });

  answers.print = () => ({ printed: true });
  await printDocument({ pdf, title: "Sheet" });
});

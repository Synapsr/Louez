import assert from "node:assert/strict";
import { test } from "node:test";

import { CHUNK_DAYS, chunkRange, getChunkIndices } from "./util.timeline-chunks";

test("a chunk runs from the store's midnight to the last moment before the next one", () => {
  const paris = chunkRange(0, "Europe/Paris");
  const losAngeles = chunkRange(0, "America/Los_Angeles");

  assert.equal(paris.start.toISOString(), "2023-12-31T23:00:00.000Z");
  assert.equal(losAngeles.start.toISOString(), "2024-01-01T08:00:00.000Z");
  assert.equal(
    losAngeles.end.getTime() + 1,
    chunkRange(1, "America/Los_Angeles").start.getTime(),
  );
});

test("chunks follow each other through a daylight saving change", () => {
  // The second chunk holds March 10, 2024, when Los Angeles springs forward.
  const chunks = [1, 2, 3].map((index) => chunkRange(index, "America/Los_Angeles"));

  assert.deepEqual(
    chunks.slice(1).map((chunk) => chunk.start.getTime()),
    chunks.slice(0, -1).map((chunk) => chunk.end.getTime() + 1),
  );
  assert.equal(chunks[2].start.toISOString(), "2024-03-25T07:00:00.000Z");
});

test("a window asks for every chunk it touches", () => {
  assert.deepEqual(getChunkIndices(new Date(2024, 0, 1), CHUNK_DAYS), [0]);
  assert.deepEqual(getChunkIndices(new Date(2024, 0, 2), CHUNK_DAYS), [0, 1]);
});

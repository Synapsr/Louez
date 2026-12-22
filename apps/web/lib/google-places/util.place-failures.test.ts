import assert from "node:assert/strict";
import { test } from "node:test";

import {
  forgetPlaceFailure,
  getPlaceFailure,
  isPlaceGone,
  rememberPlaceFailure,
  toPlaceFailure,
} from "./util.place-failures";

const NOW = Date.UTC(2026, 11, 22, 9);
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

test("a place Google no longer knows is gone; a quota or an outage is temporary", () => {
  for (const status of ["NOT_FOUND", "INVALID_REQUEST", "ZERO_RESULTS"]) {
    assert.equal(toPlaceFailure(status), "gone", status);
  }
  for (const status of ["OVER_QUERY_LIMIT", "REQUEST_DENIED", "UNKNOWN_ERROR", undefined]) {
    assert.equal(toPlaceFailure(status), "temporary", String(status));
  }
});

test("a gone place is left alone for a day, a temporary failure for five minutes", () => {
  rememberPlaceFailure("gone-place", "gone", NOW);
  assert.equal(getPlaceFailure("gone-place", NOW + 23 * HOUR), "gone");
  assert.equal(getPlaceFailure("gone-place", NOW + 24 * HOUR), null);

  rememberPlaceFailure("busy-place", "temporary", NOW);
  assert.equal(getPlaceFailure("busy-place", NOW + 4 * MINUTE), "temporary");
  assert.equal(getPlaceFailure("busy-place", NOW + 5 * MINUTE), null);
});

test("only a gone place asks the store to link its listing again", () => {
  rememberPlaceFailure("place-gone", "gone");
  rememberPlaceFailure("place-busy", "temporary");
  assert.equal(isPlaceGone("place-gone"), true);
  assert.equal(isPlaceGone("place-busy"), false);
  assert.equal(isPlaceGone("place-unknown"), false);
  assert.equal(isPlaceGone(null), false);

  forgetPlaceFailure("place-gone");
  assert.equal(isPlaceGone("place-gone"), false);
});

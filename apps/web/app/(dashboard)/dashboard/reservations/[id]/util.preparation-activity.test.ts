import assert from "node:assert/strict";
import { test } from "node:test";

import { visibleActivity } from "./util.preparation-activity";

const history = [
  { id: "a", activityType: "confirmed" },
  { id: "b", activityType: "prepared" },
  { id: "c", activityType: "modified" },
  { id: "d", activityType: "preparation_cleared" },
  { id: "e", activityType: "picked_up" },
];

test("preparation on: every entry shows, in order", () => {
  assert.deepEqual(
    visibleActivity(history, true).map((entry) => entry.id),
    ["a", "b", "c", "d", "e"],
  );
});

test("preparation off: the mark's entries are hidden, the others kept in order", () => {
  assert.deepEqual(
    visibleActivity(history, false).map((entry) => entry.id),
    ["a", "c", "e"],
  );
  assert.equal(history.length, 5, "what was recorded is left as it was");
});

import assert from "node:assert/strict";
import { test } from "node:test";

import { isRecordedInspection } from "@louez/types";

import { readInspectionRequiredRefusal } from "./inspection-required-refusal";

const refusal = (data: unknown) => Object.assign(new Error("Not changed"), { data });

test("names the inspection a required-inspection refusal asks for", () => {
  assert.equal(
    readInspectionRequiredRefusal(
      refusal({ code: "INSPECTION_REQUIRED", details: { id: "res", type: "departure" } }),
    ),
    "departure",
  );
  assert.equal(
    readInspectionRequiredRefusal(
      refusal({ code: "INSPECTION_REQUIRED", details: { id: "res", type: "return" } }),
    ),
    "return",
  );
});

test("reads no other refusal as a required inspection", () => {
  assert.equal(
    readInspectionRequiredRefusal(refusal({ code: "CONTRACT_UNSIGNED", details: { id: "res" } })),
    null,
  );
  assert.equal(
    readInspectionRequiredRefusal(refusal({ code: "INSPECTION_REQUIRED", details: {} })),
    null,
  );
  assert.equal(
    readInspectionRequiredRefusal(
      refusal({ code: "INSPECTION_REQUIRED", details: { type: "unknown" } }),
    ),
    null,
  );
  assert.equal(readInspectionRequiredRefusal(new Error("network")), null);
  assert.equal(readInspectionRequiredRefusal("INSPECTION_REQUIRED"), null);
});

test("only a finished inspection counts for a store that requires one: a draft does not", () => {
  assert.equal(isRecordedInspection("completed"), true);
  assert.equal(isRecordedInspection("signed"), true);
  assert.equal(isRecordedInspection("draft"), false);
  assert.equal(isRecordedInspection(undefined), false);
  assert.equal(isRecordedInspection(null), false);
});

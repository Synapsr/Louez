import assert from "node:assert/strict";
import { test } from "node:test";

import { hasInspectableLines } from "./util.inspectable-lines";

const catalogLine = { product: { id: "prd", name: "Kayak" } };
const typedLine = { product: null };

test("a line of the catalog is inspectable", () => {
  assert.equal(hasInspectableLines([typedLine, catalogLine]), true);
});

test("typed-in lines only, or none, leave nothing to inspect", () => {
  assert.equal(hasInspectableLines([typedLine, typedLine]), false);
  assert.equal(hasInspectableLines([]), false);
});

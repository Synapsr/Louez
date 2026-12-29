import assert from "node:assert/strict";
import { test } from "node:test";

import { readSlugSuggestions } from "./util.slug-suggestions";

// The free addresses offered under a taken one: only valid store addresses,
// as the server sent them, once each.

test("valid addresses are kept as they are, in order, once each", () => {
  assert.deepEqual(
    readSlugSuggestions({
      slug: "brest-surf",
      suggestions: ["brest-surf-2", "brest-surf-3", "brest-surf-2"],
    }),
    ["brest-surf-2", "brest-surf-3"],
  );
});

test("an address a pick would have to change, or no store may take, is left out", () => {
  assert.deepEqual(
    readSlugSuggestions({
      slug: "brest-surf",
      suggestions: ["Brest-Surf", "brest surf", "ab", "a".repeat(51), "admin", 42, null, "ok-shop"],
    }),
    ["ok-shop"],
  );
});

test("details of another shape give none", () => {
  for (const details of [undefined, null, "brest-surf-2", {}, { suggestions: "brest-surf-2" }]) {
    assert.deepEqual(readSlugSuggestions(details), []);
  }
});

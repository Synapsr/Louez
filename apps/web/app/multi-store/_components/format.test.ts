import assert from "node:assert/strict";
import { test } from "node:test";

import { formatMultiStoreAmount } from "./format";

/** Intl spaces made plain, to compare as read. */
const plain = (text: string) => text.replace(/\s/g, " ");

test("a sum across stores in one currency reads in it, in the format locale", () => {
  assert.equal(formatMultiStoreAmount(1234.5, "USD", "en-US"), "$1,234.50");
  assert.equal(plain(formatMultiStoreAmount(1234.5, "USD", "nl-NL")), "US$ 1.234,50");
  assert.equal(plain(formatMultiStoreAmount(1234.5, "EUR", "fr-FR")), "1 234,50 €");
});

test("a sum across currencies reads as a bare number, in no currency", () => {
  assert.equal(formatMultiStoreAmount(1234.5, null, "en-US"), "1,234.50");
  assert.equal(formatMultiStoreAmount(1234.5, null, "nl-NL"), "1.234,50");
});

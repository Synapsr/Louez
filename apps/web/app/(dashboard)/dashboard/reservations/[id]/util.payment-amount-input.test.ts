import assert from "node:assert/strict";
import test from "node:test";

import { formatAmountInput, parseAmountInput } from "./util.payment-amount-input";

test("a prefilled amount uses the locale's decimal mark, without grouping", () => {
  assert.equal(formatAmountInput(142.05, "fr-FR", 2), "142,05");
  assert.equal(formatAmountInput(1900, "fr-FR", 2), "1900,00");
  assert.equal(formatAmountInput(1900, "en-GB", 2), "1900.00");
  assert.equal(formatAmountInput(1500, "fr-FR", 0), "1500");
});

test("a typed amount becomes the plain decimal the write judges", () => {
  assert.equal(parseAmountInput("142,05"), "142.05");
  assert.equal(parseAmountInput("142.05"), "142.05");
  assert.equal(parseAmountInput(" 1 234,50 "), "1234.50");
  assert.equal(parseAmountInput("1 234,50"), "1234.50");
  assert.equal(parseAmountInput("1.234,50"), "1234.50");
  assert.equal(parseAmountInput("1,234.50"), "1234.50");
  assert.equal(parseAmountInput("-12,5"), "-12.5");
  assert.equal(parseAmountInput("80"), "80");
});

test("text that is no amount is left for the write to refuse", () => {
  assert.equal(parseAmountInput("abc"), "abc");
  assert.equal(parseAmountInput(""), "");
});

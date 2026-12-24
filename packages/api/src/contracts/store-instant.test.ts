import assert from "node:assert/strict";
import { test } from "node:test";

import { storeInstant } from "./store-instant";

test("a text stays as sent, with or without its offset: the handler knows the store's clock", () => {
  for (const text of [
    "2027-03-01",
    "2027-03-01T18:00",
    "2027-03-01T18:00:00",
    "2027-03-01T18:00:00.000Z",
    "2027-03-01T18:00:00+09:00",
    "2027-03-01T18:00-08:00",
    "2027-03-01T18:00Z",
  ]) {
    assert.equal(storeInstant.parse(text), text);
  }
});

test("a date from the dashboard is an instant already", () => {
  const instant = new Date("2027-03-01T18:00:00.000Z");
  assert.equal(storeInstant.parse(instant), instant);
});

test("nothing else is read as a date, by any clock", () => {
  for (const value of [
    null,
    undefined,
    0,
    true,
    "",
    "2027-02-30",
    "2027-02-30T10:00:00",
    "2027-02-30T10:00:00Z",
    "2027-02-30T10:00Z",
    "2027-03-01T25:00:00",
    "2027-03-01 18:00",
    "March 1, 2027",
    "03/01/2027",
    new Date(Number.NaN),
  ]) {
    assert.equal(storeInstant.safeParse(value).success, false, String(value));
  }
});

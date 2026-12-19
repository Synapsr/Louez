import assert from "node:assert/strict";
import { test } from "node:test";

import { customerMatchesSearch, foldSearchText, parseCustomerSearch } from "./customer-search";

const lucie = {
  firstName: "QA Clients Lucie",
  lastName: "Habituée",
  email: "megane+qa-clients-1@lumy.bzh",
  phone: "+33639980001",
  companyName: null,
};

const armor = {
  firstName: "Alice",
  lastName: "Bideau",
  email: "alice@example.com",
  phone: "07 29 17 38 82",
};

const atelier = {
  firstName: "Camille",
  lastName: "Atelier",
  email: "camille@example.com",
  phone: null,
  companyName: "Atelier Pointu",
};

const matches = (customer: Parameters<typeof customerMatchesSearch>[0], query: string) =>
  customerMatchesSearch(customer, parseCustomerSearch(query));

test("reads every way of typing a number as its national digits", () => {
  for (const query of [
    "06 39 98 00 01",
    "0639980001",
    "+33639980001",
    "+33 6 39 98 00 01",
    "0033 6 39 98 00 01",
    "639980001",
    "06.39.98.00.01",
  ]) {
    assert.deepEqual(parseCustomerSearch(query).phoneDigits, ["639980001"], query);
  }
});

test("drops a country code typed without its plus", () => {
  assert.deepEqual(parseCustomerSearch("33639980001").phoneDigits, ["33639980001", "639980001"]);
  assert.deepEqual(parseCustomerSearch("3263998000").phoneDigits, ["3263998000"]);
});

test("ignores text and too short numbers as phone numbers", () => {
  assert.deepEqual(parseCustomerSearch("Lucie").phoneDigits, []);
  assert.deepEqual(parseCustomerSearch("lucie2024").phoneDigits, []);
  assert.deepEqual(parseCustomerSearch("06").phoneDigits, []);
  assert.deepEqual(parseCustomerSearch("063").phoneDigits, []);
  assert.deepEqual(parseCustomerSearch("0639").phoneDigits, ["639"]);
});

test("splits the query into words, once each", () => {
  assert.deepEqual(parseCustomerSearch("  Lucie   Habituée lucie ").words, [
    "Lucie",
    "Habituée",
    "lucie",
  ]);
  assert.deepEqual(parseCustomerSearch("   ").words, []);
});

test("finds an international stored number from any typed form", () => {
  for (const query of ["06 39 98 00 01", "0639980001", "+33639980001", "639980001", "06 39"]) {
    assert.equal(matches(lucie, query), true, query);
  }
  assert.equal(matches(lucie, "06 39 98 00 02"), false);
});

test("finds a national stored number from any typed form", () => {
  for (const query of [
    "07 29 17 38 82",
    "0729173882",
    "+33729173882",
    "+33 7 29 17 38 82",
    "729173882",
  ]) {
    assert.equal(matches(armor, query), true, query);
  }
  assert.equal(matches(armor, "0729173883"), false);
});

test("finds first and last name together, in any order", () => {
  assert.equal(matches(lucie, "Lucie Habituée"), true);
  assert.equal(matches(lucie, "Habituée Lucie"), true);
  assert.equal(matches(lucie, "lucie habituee"), true);
  assert.equal(matches(lucie, "Lucie Martin"), false);
});

test("keeps finding partial names, email and company", () => {
  assert.equal(matches(lucie, "habit"), true);
  assert.equal(matches(lucie, "qa-clients-1@"), true);
  assert.equal(matches(atelier, "Pointu"), true);
  assert.equal(matches(atelier, "atelier pointu"), true);
  assert.equal(matches(atelier, "Durand"), false);
});

test("folds case and accents", () => {
  assert.equal(foldSearchText("Maëlle ÉLOÏSE"), "maelle eloise");
});

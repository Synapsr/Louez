import assert from "node:assert/strict";
import { test } from "node:test";

import { userMessageToSave } from "./util.user-message-to-save";

const question = [
  { role: "assistant", content: "Bonjour" },
  { role: "user", content: "Mes réservations de demain ?" },
];

test("a new question is stored", () => {
  assert.equal(userMessageToSave(question, "submit-message", null), "Mes réservations de demain ?");
  assert.equal(userMessageToSave(question, undefined, null), "Mes réservations de demain ?");
});

test("a retry of a stored question does not store it twice", () => {
  assert.equal(
    userMessageToSave(question, "regenerate-message", "Mes réservations de demain ?"),
    null,
  );
});

test("a retry of a question the failed request never stored stores it", () => {
  assert.equal(
    userMessageToSave(question, "regenerate-message", "Une question plus ancienne"),
    "Mes réservations de demain ?",
  );
  assert.equal(
    userMessageToSave(question, "regenerate-message", null),
    "Mes réservations de demain ?",
  );
});

test("nothing is stored when the last message is not the person's", () => {
  assert.equal(
    userMessageToSave([{ role: "assistant", content: "…" }], "submit-message", null),
    null,
  );
});

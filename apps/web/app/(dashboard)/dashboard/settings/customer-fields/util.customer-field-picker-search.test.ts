import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { matchesPickerQuery } from "./util.customer-field-picker-search";

// "Ajouter un champ" finds a type or a template by what it is for, not only by
// its name: the concepts a type covers are part of what is searched.

const number = ["Nombre", "Taille (cm)", "taille, poids, pointure, âge, quantité"];

describe("matchesPickerQuery", () => {
  test("nothing typed shows everything", () => {
    assert.equal(matchesPickerQuery("  ", number), true);
  });

  test("a concept finds its type, accents and case aside", () => {
    assert.equal(matchesPickerQuery("Poids", number), true);
    assert.equal(matchesPickerQuery("age", number), true);
  });

  test("a word cut short or a plural still finds it", () => {
    assert.equal(matchesPickerQuery("taill", number), true);
    assert.equal(matchesPickerQuery("pointures", number), true);
  });

  test("every word typed must match", () => {
    assert.equal(matchesPickerQuery("taille couleur", number), false);
  });

  test("an unrelated word finds nothing", () => {
    assert.equal(matchesPickerQuery("signature", number), false);
  });
});

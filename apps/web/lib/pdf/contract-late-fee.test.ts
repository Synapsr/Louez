import assert from "node:assert/strict";
import * as nodeModule from "node:module";
import { test } from "node:test";

import { locales } from "@/i18n/config";

// The late fee condition of a contract: the rule the reservation keeps, in
// each of the contract's languages, with the figures its customer accepted.

// The format locale of the instance imports "server-only", which throws outside Next.
Reflect.get(
  nodeModule,
  "registerHooks",
)({
  resolve: (
    specifier: string,
    context: unknown,
    next: (specifier: string, context: unknown) => unknown,
  ) =>
    specifier === "server-only"
      ? { url: "node:module", shortCircuit: true }
      : next(specifier, context),
});
const loadContractWords = () => import("./contract-i18n");

const RULE = {
  method: "fixed_per_day",
  amount: "15.00",
  graceMinutes: 60,
  cap: "100.00",
} as const;

test("the condition states the price, the grace period and the cap", async () => {
  const { formatContractLateFee } = await loadContractWords();
  assert.equal(
    formatContractLateFee("fr", RULE, "EUR"),
    "Un retour en retard est facturé en plus de la location : 15,00 € par jour commencé. Délai de grâce, jamais facturé : 1 heure. Jamais plus de 100,00 € au total.",
  );
});

test("at the rental rate, without grace nor cap, it is one sentence", async () => {
  const { formatContractLateFee } = await loadContractWords();
  assert.equal(
    formatContractLateFee(
      "en",
      { method: "rental_rate", amount: null, graceMinutes: 0, cap: null },
      "EUR",
    ),
    "A late return is charged on top of the rental: each late item costs what extending it until it is back would have cost.",
  );
});

for (const locale of locales) {
  test(`${locale}: every figure is written, in signs the document's font has`, async () => {
    const { formatContractLateFee } = await loadContractWords();
    const condition = formatContractLateFee(locale, RULE, "EUR");
    assert.match(condition, /15/);
    assert.match(condition, /100/);
    assert.doesNotMatch(condition, /[  {}]/);
  });
}

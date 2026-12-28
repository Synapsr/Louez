import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { createTranslator } from "next-intl";

import { locales } from "@/i18n/config";

/**
 * Late fees in every language: each locale holds every key English holds, with
 * the same variables, in its own words, and each sentence formats.
 */

type Tree = { [key: string]: string | Tree };

const catalogs = Object.fromEntries(
  locales.map((locale) => [
    locale,
    JSON.parse(readFileSync(new URL(`../../messages/${locale}.json`, import.meta.url), "utf8")),
  ]),
) as Record<(typeof locales)[number], Tree>;

const at = (tree: Tree, path: string) =>
  path
    .split(".")
    .reduce<string | Tree | undefined>(
      (node, key) => (typeof node === "object" ? node[key] : undefined),
      tree,
    );

/** The blocks that only speak of late fees: every key under them is checked. */
const BLOCKS = [
  "common.lateFee",
  "dashboard.reservations.lateFee",
  "dashboard.reservations.requestPaymentModal.types.late_fee",
  "dashboard.settings.lateFees",
  "errors.lateFee",
];

/** The keys late fees added beside others. */
const KEYS = [
  "contract.paymentTypes.late_fee",
  "dashboard.reservations.activity.late_fee_adjusted",
  "dashboard.reservations.activity.late_fee_applied",
  "dashboard.reservations.activity.late_fee_waived",
  "dashboard.reservations.partialReturn.cancelLateFee",
  "dashboard.reservations.payment.deleteBlocked.credited",
  "dashboard.reservations.payment.deleteBlocked.invoiced",
  "dashboard.reservations.payment.deleteBlockedHint.credited",
  "dashboard.reservations.payment.deleteBlockedHint.invoiced",
  "dashboard.reservations.payment.types.lateFee",
  "dashboard.reservations.paymentBadge.lateFeeToCollect",
  "errors.partialReturn.actionReused",
  "errors.paymentInvoiced",
  "handoff.operation_approval.display.choices.paymentType.late_fee",
  "handoff.operation_approval.display.facts.keptFromDeposit",
  "handoff.operation_approval.display.headline.keepLateFee",
  "storefront.account.paymentHistory.types.late_fee",
  "storefront.account.updates.payment_added_late_fee",
  "storefront.pay.requestKind.late_fee",
];

const leaves = (tree: Tree, prefix: string): string[] =>
  Object.entries(tree).flatMap(([key, value]) =>
    typeof value === "string" ? [`${prefix}.${key}`] : leaves(value, `${prefix}.${key}`),
  );

const expected = [
  ...BLOCKS.flatMap((block) => {
    const tree = at(catalogs.en, block);
    assert.ok(tree && typeof tree === "object", `English has no ${block}`);
    return leaves(tree, block);
  }),
  ...KEYS,
];

/** Words a language shares with English. */
const SAME_AS_ENGLISH = new Set(["nl dashboard.settings.lateFees.cap"]);

/** The names a message takes: `{amount}`, `{days, plural, …}`, `<v>`. */
const variablesOf = (message: string) =>
  [
    ...new Set(
      [...message.matchAll(/\{(\w+)(?=[,}])|<(\w+)>/g)].map(([, name, tag]) => name ?? `<${tag}>`),
    ),
  ].sort();

test("the thirteen languages are checked", () => {
  assert.equal(locales.length, 13);
  assert.ok(expected.length > 70);
});

for (const locale of locales) {
  test(`${locale}: every late fee key, with English's variables, in its own words`, () => {
    for (const path of expected) {
      const message = at(catalogs[locale], path);
      const english = at(catalogs.en, path);
      assert.ok(typeof message === "string" && message.trim(), `${locale} lacks ${path}`);
      assert.ok(typeof english === "string", `en lacks ${path}`);
      assert.deepEqual(variablesOf(message), variablesOf(english), `${locale} ${path}`);
      if (locale !== "en" && !SAME_AS_ENGLISH.has(`${locale} ${path}`)) {
        assert.notEqual(message, english, `${locale} ${path} is in English`);
      }
    }
    for (const block of BLOCKS) {
      const tree = at(catalogs[locale], block);
      assert.ok(tree && typeof tree === "object");
      assert.deepEqual(
        leaves(tree, block).sort(),
        expected.filter((path) => path.startsWith(`${block}.`)).sort(),
        `${locale} ${block} has keys English does not`,
      );
    }
  });

  test(`${locale}: the settings' example formats for one day and for several`, () => {
    const example = at(catalogs[locale], "dashboard.settings.lateFees.exampleDaily");
    const t = createTranslator({ locale, messages: { example: example as string } });
    for (const days of [1, 2, 5]) {
      const said = t("example", { price: "15 €", days, amount: "30 €" });
      assert.ok(said.includes(String(days)) && said.includes("30 €"), said);
      assert.ok(!/[{}#]/.test(said), said);
    }
  });
}

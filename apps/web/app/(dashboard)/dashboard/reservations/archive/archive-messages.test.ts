import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";

import { parse, type MessageFormatElement } from "@formatjs/icu-messageformat-parser";
import { createTranslator } from "next-intl";

import { ARCHIVE_BLOCKER_TEXTS } from "@louez/api/contracts/reservation-archive";
import { supportedLocales } from "@louez/types";

// The archive's words in every language the dashboard speaks: the same keys
// as English, none empty, each with English's ICU arguments, and a message
// for each reason a reservation is kept out of the archive.

const directory = new URL("../../../../../messages/", import.meta.url);
const readCatalog = (locale: string): Record<string, unknown> =>
  JSON.parse(readFileSync(new URL(`${locale}.json`, directory), "utf8"));

/** The archive's own keys, wherever they live in the catalog. */
const ARCHIVE_PATHS = [
  "dashboard.reservations.archive",
  "dashboard.breadcrumbs.reservationsArchive",
  "dashboard.reservations.activity.archived",
  "dashboard.reservations.activity.restored",
  "errors.reservationArchived",
  "dashboard.reservations.payment.stripeRefund.errors.archived",
  ...Object.values(ARCHIVE_BLOCKER_TEXTS).map((text) => text.i18nKey),
];

const at = (catalog: Record<string, unknown>, path: string): unknown =>
  path
    .split(".")
    .reduce<unknown>(
      (node, key) =>
        node && typeof node === "object" ? (node as Record<string, unknown>)[key] : undefined,
      catalog,
    );

const flatten = (value: unknown, prefix: string): Record<string, string> => {
  if (typeof value === "string") return { [prefix]: value };
  assert.ok(value && typeof value === "object", `${prefix} is missing`);
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, child]) =>
      Object.entries(flatten(child, `${prefix}.${key}`)),
    ),
  );
};

const archiveMessages = (catalog: Record<string, unknown>) =>
  Object.assign({}, ...ARCHIVE_PATHS.map((path) => flatten(at(catalog, path), path))) as Record<
    string,
    string
  >;

const argumentsOf = (message: string): string[] => {
  const names = new Set<string>();
  const walk = (elements: MessageFormatElement[]) => {
    for (const element of elements) {
      if ("value" in element && element.type !== 0) names.add(String(element.value));
      if ("options" in element) {
        for (const option of Object.values(element.options)) walk(option.value);
      }
    }
  };
  walk(parse(message));
  return [...names].sort();
};

test("the thirteen catalogs are the dashboard's languages", () => {
  const files = readdirSync(directory)
    .filter((name) => name.endsWith(".json"))
    .map((name) => name.replace(".json", ""))
    .sort();
  assert.deepEqual(files, [...supportedLocales].sort());
  assert.equal(files.length, 13);
});

const english = archiveMessages(readCatalog("en"));

for (const locale of supportedLocales) {
  test(`${locale}: the archive's keys and ICU arguments match English`, () => {
    const translated = archiveMessages(readCatalog(locale));
    assert.deepEqual(Object.keys(translated).sort(), Object.keys(english).sort());
    for (const [key, source] of Object.entries(english)) {
      const message = translated[key] ?? "";
      assert.ok(message.trim(), `${locale}: ${key} is empty`);
      assert.deepEqual(argumentsOf(message), argumentsOf(source), `${locale}: ${key}`);
    }

    const t = createTranslator({
      locale,
      // Read untyped, as the app loads a catalog: the keys are checked here, at run time.
      messages: JSON.parse(readFileSync(new URL(`${locale}.json`, directory), "utf8")),
      onError: (error) => {
        throw error;
      },
    });
    for (const { i18nKey } of Object.values(ARCHIVE_BLOCKER_TEXTS)) {
      assert.notEqual(t(i18nKey), i18nKey, `${locale}: ${i18nKey}`);
    }
    assert.ok(t("dashboard.reservations.archive.banner.title", { date: "1 June 2030" }).length > 0);
  });
}

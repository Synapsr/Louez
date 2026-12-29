import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { createTranslator } from "next-intl";

import { locales } from "@/i18n/config";

import { formatDurationLabel, withDurationLabel } from "./util.duration-label";

const HOUR = 60;
const DAY = 24 * HOUR;

const messagesOf = (locale: string) =>
  JSON.parse(readFileSync(new URL(`../../messages/${locale}.json`, import.meta.url), "utf8"));

/** A store rule's duration in words, as `locale` says it. */
const durationIn = (locale: string) => {
  const t = createTranslator({ locale, messages: messagesOf(locale) });
  return (minutes: number) => formatDurationLabel((key, values) => t(key, values), minutes);
};

/** A server error as the checkout shows it, its params as the server sent them. */
const serverErrorIn = (locale: string) => {
  const t = createTranslator({ locale, messages: messagesOf(locale), namespace: "errors" });
  const duration = durationIn(locale);
  return (key: string, params: Record<string, string | number>) =>
    t(key, withDurationLabel(params, duration));
};

test("in English and French, one or more days, hours and minutes, in words", () => {
  for (const [locale, expected] of [
    ["en", ["1 day", "2 days", "1 hour", "3 hours", "1 minute", "30 minutes", "7 days"]],
    ["fr", ["1 jour", "2 jours", "1 heure", "3 heures", "1 minute", "30 minutes", "7 jours"]],
  ] as const) {
    const duration = durationIn(locale);
    assert.deepEqual(
      [DAY, 2 * DAY, HOUR, 3 * HOUR, 1, 30, 7 * DAY].map(duration),
      expected,
      locale,
    );
  }
});

test("in the unit the compact form names: an hour and a half stays in minutes", () => {
  assert.equal(durationIn("en")(90), "90 minutes");
  assert.equal(durationIn("fr")(25 * HOUR), "25 heures");
});

test("languages with more plural forms take the one each count needs", () => {
  const polish = durationIn("pl");
  assert.deepEqual([2 * HOUR, 5 * HOUR, HOUR, 2 * DAY].map(polish), [
    "2 godziny",
    "5 godzin",
    "1 godzina",
    "2 dni",
  ]);
  const russian = durationIn("ru");
  assert.deepEqual([2 * DAY, 5 * DAY, 3 * HOUR].map(russian), ["2 дня", "5 дней", "3 часа"]);
});

test("every language says each duration with its count, never the compact form", () => {
  for (const locale of locales) {
    const duration = durationIn(locale);
    for (const [minutes, count] of [
      [1, 1],
      [30, 30],
      [HOUR, 1],
      [3 * HOUR, 3],
      [DAY, 1],
      [2 * DAY, 2],
    ] as const) {
      const label = duration(minutes);
      assert.ok(label.includes(String(count)), `${locale}: ${label}`);
      assert.doesNotMatch(label, /^\d+\s?(d|h|min)$/, `${locale}: ${label}`);
    }
  }
});

test("a server's duration error reads in words, in English and French", () => {
  const en = serverErrorIn("en");
  assert.equal(
    en("minRentalDurationViolation", { duration: "1h", durationMinutes: HOUR }),
    "The rental duration must be at least 1 hour",
  );
  assert.equal(
    en("maxRentalDurationViolation", { duration: "7d", durationMinutes: 7 * DAY }),
    "The rental duration cannot exceed 7 days",
  );
  assert.equal(
    en("advanceNoticeViolation", {
      duration: "30 min",
      durationMinutes: 30,
      advanceNoticeMinutes: 30,
      minimumStartTime: "2030-06-03T07:00:00.000Z",
    }),
    "Reservations must be made at least 30 minutes in advance",
  );

  const fr = serverErrorIn("fr");
  assert.equal(
    fr("minRentalDurationViolation", { duration: "2d", durationMinutes: 2 * DAY }),
    "La durée de location doit être d'au moins 2 jours",
  );
  assert.equal(
    fr("maxRentalDurationViolation", { duration: "1d", durationMinutes: DAY }),
    "La durée de location ne peut pas dépasser 1 jour",
  );
  assert.equal(
    fr("advanceNoticeViolation", { duration: "3h", durationMinutes: 3 * HOUR }),
    "La réservation doit être effectuée au moins 3 heures à l'avance",
  );
});

test("a maximum reads with no article that a single day would break", () => {
  const oneDay = { duration: "1d", durationMinutes: DAY };
  assert.equal(
    serverErrorIn("es")("maxRentalDurationViolation", oneDay),
    "La duración del alquiler no puede superar 1 día",
  );
  assert.equal(
    serverErrorIn("it")("maxRentalDurationViolation", oneDay),
    "La durata del noleggio non può superare 1 giorno",
  );
});

test("in Russian a notice or a maximum names its duration as it is said alone", () => {
  const t = createTranslator({ locale: "ru", messages: messagesOf("ru") });
  const duration = durationIn("ru");
  const lines = (minutes: number) => {
    const params = { duration: duration(minutes) };
    return [
      t("storefront.dateSelection.errors.advanceNotice", params),
      t("storefront.checkout.advanceNotice.guidance", { ...params, minimum: "10:00" }),
      t("errors.advanceNoticeViolation", params),
      t("errors.maxRentalDurationViolation", params),
    ];
  };
  assert.deepEqual(lines(1), [
    "Минимальное время между бронированием и получением — 1 минута.",
    "Минимальное время между бронированием и началом аренды — 1 минута. Выберите время начала, начиная с 10:00.",
    "Минимальный срок предварительного бронирования — 1 минута.",
    "Максимальная продолжительность аренды — 1 минута.",
  ]);
  for (const line of lines(21)) assert.match(line, / — 21 минута\./);
  for (const line of lines(2 * DAY)) assert.match(line, / — 2 дня\./);
});

test("params without their minutes are shown as they came", () => {
  assert.equal(
    serverErrorIn("fr")("minRentalDurationViolation", { duration: "2d" }),
    "La durée de location doit être d'au moins 2d",
  );
  assert.equal(withDurationLabel(undefined, String), undefined);
});

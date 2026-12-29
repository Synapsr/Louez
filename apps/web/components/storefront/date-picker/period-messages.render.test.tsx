import "@/lib/testing/install-dom";

import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import { NextIntlClientProvider } from "next-intl";

import { mount } from "@/lib/testing/dom";
import type { RentalPeriodIssue } from "@/lib/utils/util.rental-period";
import en from "@/messages/en.json";
import fr from "@/messages/fr.json";

import type { DayRefusal } from "./core/types";
import { useDayRefusalMessage } from "./use-day-refusal-message";
import { usePeriodIssueMessage } from "./use-period-issue-message";

// The calendar's lines name a store rule's duration in words, in the
// visitor's language: never "2d" nor "1h".

const HOUR = 60;
const DAY = 24 * HOUR;
const CATALOGS = { en, fr };

let unmount = () => {};
afterEach(() => {
  unmount();
  unmount = () => {};
});

const Lines = ({ refusal, issue }: { refusal: DayRefusal; issue: RentalPeriodIssue }) => {
  const refusalMessage = useDayRefusalMessage();
  const issueMessage = usePeriodIssueMessage();
  return (
    <>
      <p data-line="refusal">{refusalMessage(refusal)}</p>
      <p data-line="issue">{issueMessage({ ok: false, issue })}</p>
    </>
  );
};

/** The refused day's line and the period's issue, as `locale` shows them. */
const linesIn = (locale: keyof typeof CATALOGS, refusal: DayRefusal, issue: RentalPeriodIssue) => {
  unmount();
  ({ unmount } = mount(
    <NextIntlClientProvider locale={locale} timeZone="Europe/Paris" messages={CATALOGS[locale]}>
      <Lines refusal={refusal} issue={issue} />
    </NextIntlClientProvider>,
  ));
  const text = (line: string) => document.querySelector(`[data-line="${line}"]`)?.textContent;
  return [text("refusal"), text("issue")];
};

test("a refused day inside the advance notice says the notice in words", () => {
  const minimum = { code: "min_duration", minutes: HOUR } as const;
  assert.deepEqual(linesIn("en", { code: "advance_notice", minutes: 2 * DAY }, minimum), [
    "This store needs 2 days of notice before pickup.",
    "The minimum rental duration is 1 hour.",
  ]);
  assert.deepEqual(linesIn("fr", { code: "advance_notice", minutes: 2 * DAY }, minimum), [
    "Cette boutique demande un délai de 2 jours avant le départ.",
    "La durée minimale de location est de 1 heure.",
  ]);
  const past = { code: "past" } as const;
  assert.equal(
    linesIn("en", { code: "advance_notice", minutes: DAY }, minimum)[0],
    "This store needs 1 day of notice before pickup.",
  );
  assert.equal(
    linesIn("fr", past, { code: "advance_notice", minutes: 30 })[1],
    "Cette boutique demande un délai de 30 minutes avant le départ.",
  );
});

test("the period's own limits say their durations in words", () => {
  const past = { code: "past" } as const;
  assert.deepEqual(
    [
      linesIn("en", past, { code: "max_duration", minutes: 3 * HOUR })[1],
      linesIn("en", past, { code: "min_duration", minutes: DAY })[1],
      linesIn("en", past, { code: "max_duration", minutes: 7 * DAY })[1],
    ],
    [
      "The maximum rental duration is 3 hours.",
      "The minimum rental duration is 1 day.",
      "The maximum rental duration is 7 days.",
    ],
  );
  assert.deepEqual(
    [
      linesIn("fr", past, { code: "max_duration", minutes: 3 * HOUR })[1],
      linesIn("fr", past, { code: "min_duration", minutes: DAY })[1],
      linesIn("fr", past, { code: "advance_notice", minutes: HOUR })[1],
    ],
    [
      "La durée maximale de location est de 3 heures.",
      "La durée minimale de location est de 1 jour.",
      "Cette boutique demande un délai de 1 heure avant le départ.",
    ],
  );
});

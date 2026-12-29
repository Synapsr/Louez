import assert from "node:assert/strict";
import { test } from "node:test";

import { STORE_NOT_ACCEPTING_RESERVATIONS_ERROR } from "@louez/types";
import { formatDurationFromMinutes } from "@louez/utils";

import { describePhoneQuoteError } from "./errors";

// What the phone receptionist tells a caller when the card gate refuses the booking
// (louez-billing docs/api, README §8.4): its own sentence in every spoken language,
// with no billing reason.

const LANGUAGES = ["fr", "en", "de", "es", "it", "nl", "pl", "pt"];

test("a closed card gate has its own sentence in every language, never the default", () => {
  for (const language of LANGUAGES) {
    const sentence = describePhoneQuoteError(
      STORE_NOT_ACCEPTING_RESERVATIONS_ERROR,
      undefined,
      language,
    );
    assert.notEqual(sentence, describePhoneQuoteError(undefined, undefined, language), language);
    assert.doesNotMatch(sentence, /billing|factur|card|carte|paiement|payment/i, language);
  }
});

test("an unknown language speaks English", () => {
  assert.equal(
    describePhoneQuoteError(STORE_NOT_ACCEPTING_RESERVATIONS_ERROR, undefined, "ja"),
    describePhoneQuoteError(STORE_NOT_ACCEPTING_RESERVATIONS_ERROR, undefined, "en"),
  );
});

test("a store rule's duration is spoken in words from the compact form the server sends", () => {
  // The params `validate-rental-window` sends: the compact form, then the minutes.
  const params = (minutes: number) => ({
    duration: formatDurationFromMinutes(minutes),
    durationMinutes: minutes,
  });
  assert.deepEqual(
    [24 * 60, 2 * 60, 30].map((minutes) => params(minutes).duration),
    ["1d", "2h", "30 min"],
  );

  for (const [language, expected] of [
    [
      "fr",
      [
        "Il faut réserver au moins 1 jour à l'avance.",
        "La durée minimale de location est de 2 heures.",
        "La durée maximale de location est de 30 minutes.",
      ],
    ],
    [
      "en",
      [
        "Reservations need to be made at least 1 day in advance.",
        "The minimum rental duration is 2 hours.",
        "The maximum rental duration is 30 minutes.",
      ],
    ],
  ] as const) {
    assert.deepEqual(
      [
        describePhoneQuoteError("errors.advanceNoticeViolation", params(24 * 60), language),
        describePhoneQuoteError("errors.minRentalDurationViolation", params(2 * 60), language),
        describePhoneQuoteError("errors.maxRentalDurationViolation", params(30), language),
      ],
      expected,
      language,
    );
  }
});

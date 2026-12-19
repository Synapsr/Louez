import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  aiCreditsRunway,
  aiCreditsSpendParts,
  splitAroundFirst,
  type AiCreditsSpendByUse,
} from "./util.ai-credits-recap";

const spend = (over: Partial<AiCreditsSpendByUse> = {}): AiCreditsSpendByUse => ({
  conversations: 0,
  calls: 0,
  numberRental: 0,
  photos: 0,
  ...over,
});

describe("aiCreditsSpendParts", () => {
  test("keeps a fixed order and drops the uses that spent nothing", () => {
    assert.deepEqual(aiCreditsSpendParts(spend({ photos: 2, conversations: 6 })), [
      { use: "conversations", credits: 6, share: 75 },
      { use: "photos", credits: 2, share: 25 },
    ]);
  });

  test("the voice agent's calls and number rental are one use", () => {
    assert.deepEqual(aiCreditsSpendParts(spend({ calls: 4.5, numberRental: 20 })), [
      { use: "voice", credits: 24.5, share: 100 },
    ]);
  });

  test("shares always add up to 100", () => {
    const parts = aiCreditsSpendParts(spend({ conversations: 1, calls: 1, photos: 1 }));
    assert.deepEqual(
      parts.map((part) => part.share),
      [34, 33, 33],
    );
    const uneven = aiCreditsSpendParts(spend({ conversations: 4.6, calls: 0.2, photos: 2 }));
    assert.equal(
      uneven.reduce((sum, part) => sum + part.share, 0),
      100,
    );
  });

  test("a month without spend has no parts", () => {
    assert.deepEqual(aiCreditsSpendParts(spend()), []);
  });
});

describe("aiCreditsRunway", () => {
  const on23rd = new Date(2026, 10, 23, 15);

  test("balance ÷ the average spend per day elapsed, rounded down", () => {
    // 23 credits over 23 days = 1 a day: 10 credits last 10 days.
    assert.deepEqual(aiCreditsRunway({ balance: 10, spentThisMonth: 23, now: on23rd }), {
      unit: "days",
      count: 10,
    });
    assert.deepEqual(aiCreditsRunway({ balance: 3, spentThisMonth: 7, now: on23rd }), {
      unit: "days",
      count: 9,
    });
  });

  test("under a day says so instead of « 0 days »", () => {
    assert.deepEqual(aiCreditsRunway({ balance: 0.5, spentThisMonth: 23, now: on23rd }), {
      unit: "lessThanDay",
    });
  });

  test("long runways read in months, then as « over a year »", () => {
    assert.deepEqual(aiCreditsRunway({ balance: 120, spentThisMonth: 23, now: on23rd }), {
      unit: "months",
      count: 4,
    });
    assert.deepEqual(aiCreditsRunway({ balance: 500, spentThisMonth: 23, now: on23rd }), {
      unit: "overYear",
    });
  });

  test("nothing to project: unlimited, used up, or no spend yet", () => {
    assert.equal(aiCreditsRunway({ balance: null, spentThisMonth: 5, now: on23rd }), null);
    assert.equal(aiCreditsRunway({ balance: 0, spentThisMonth: 5, now: on23rd }), null);
    assert.equal(aiCreditsRunway({ balance: 10, spentThisMonth: 0, now: on23rd }), null);
  });
});

describe("splitAroundFirst", () => {
  test("sets the number and its unit apart, the sentence unchanged around them", () => {
    assert.deepEqual(splitAroundFirst("À ce rythme, votre solde couvre environ 9 jours.", "9"), {
      before: "À ce rythme, votre solde couvre environ ",
      match: "9 jours",
      after: ".",
    });
  });

  test("no word right after the number: the number alone", () => {
    assert.deepEqual(splitAroundFirst("約9日分です。", "9"), {
      before: "約",
      match: "9",
      after: "日分です。",
    });
    assert.deepEqual(splitAroundFirst("Covers 12, roughly.", "12"), {
      before: "Covers ",
      match: "12",
      after: ", roughly.",
    });
  });

  test("no match, or nothing to look for: null", () => {
    assert.equal(splitAroundFirst("Moins d'un jour.", "9"), null);
    assert.equal(splitAroundFirst("Moins d'un jour.", ""), null);
  });
});

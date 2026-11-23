import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  aiCreditsRecapLead,
  aiCreditsRunway,
  aiCreditsSuggestions,
  type AiCreditsMonthSummary,
} from "./util.ai-credits-recap";

const summary = (over: Partial<AiCreditsMonthSummary> = {}): AiCreditsMonthSummary => ({
  conversations: 0,
  convertedConversations: 0,
  calls: 0,
  images: 0,
  credits: 0,
  ...over,
});

describe("aiCreditsRecapLead", () => {
  test("lists only the uses the month paid for, in a fixed order", () => {
    assert.deepEqual(aiCreditsRecapLead(summary({ images: 1, conversations: 5, credits: 7 })), {
      kind: "uses",
      uses: ["conversations", "images"],
    });
  });

  test("credits spent on nothing counted (a number's rental) still say so", () => {
    assert.deepEqual(aiCreditsRecapLead(summary({ credits: 20 })), { kind: "creditsOnly" });
  });

  test("a month without spend is quiet, not a row of zeros", () => {
    assert.deepEqual(aiCreditsRecapLead(summary()), { kind: "quiet" });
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

describe("aiCreditsSuggestions", () => {
  const shop = {
    balance: 50,
    runway: null,
    canTopup: true,
    autoTopupEnabled: false,
    advisorEnabled: true,
    voiceEnabled: true,
    imagesThisMonth: 1,
  };

  test("a low balance without automatic recharge asks for it first, then a recharge", () => {
    assert.deepEqual(aiCreditsSuggestions({ ...shop, balance: 3, advisorEnabled: false }), [
      "autoTopup",
      "recharge",
    ]);
  });

  test("a low balance with automatic recharge on needs nothing", () => {
    assert.deepEqual(aiCreditsSuggestions({ ...shop, balance: 3, autoTopupEnabled: true }), []);
  });

  test("a used-up balance asks for a recharge first", () => {
    assert.deepEqual(aiCreditsSuggestions({ ...shop, balance: 0 }), ["recharge", "autoTopup"]);
    assert.deepEqual(aiCreditsSuggestions({ ...shop, balance: 0, autoTopupEnabled: true }), [
      "recharge",
    ]);
  });

  test("no money step where recharging is not sold", () => {
    assert.deepEqual(aiCreditsSuggestions({ ...shop, balance: 3, canTopup: false }), []);
  });

  test("a short runway on a fine balance suggests automatic recharge", () => {
    assert.deepEqual(
      aiCreditsSuggestions({ ...shop, runway: { unit: "days", count: 4 }, voiceEnabled: false }),
      ["autoTopup", "voice"],
    );
    assert.deepEqual(aiCreditsSuggestions({ ...shop, runway: { unit: "days", count: 30 } }), []);
  });

  test("a comfortable balance suggests unused features, never more than two", () => {
    assert.deepEqual(
      aiCreditsSuggestions({
        ...shop,
        advisorEnabled: false,
        voiceEnabled: false,
        imagesThisMonth: 0,
      }),
      ["advisor", "photos"],
    );
    assert.deepEqual(aiCreditsSuggestions({ ...shop, balance: null, voiceEnabled: false }), [
      "voice",
    ]);
  });
});

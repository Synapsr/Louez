import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  aiCreditsAlert,
  aiCreditsLevel,
  creditsEquivalent,
  formatCredits,
  secondsToMinutes,
} from "./util.ai-credits";

describe("formatCredits", () => {
  test("decimals follow the locale: a comma in French, a point in English", () => {
    assert.equal(formatCredits(0.7, "fr"), "0,7");
    assert.equal(formatCredits(-0.9, "fr"), "-0,9");
    assert.equal(formatCredits(0.7, "en"), "0.7");
  });

  test("whole credits stay whole, anything else keeps one decimal", () => {
    assert.equal(formatCredits(6, "fr"), "6");
    assert.equal(formatCredits(2.96, "fr"), "3");
    assert.equal(formatCredits(3.14159, "en"), "3.1");
  });
});

describe("secondsToMinutes", () => {
  test("a started minute is billed", () => {
    assert.equal(secondsToMinutes(0), 0);
    assert.equal(secondsToMinutes(1), 1);
    assert.equal(secondsToMinutes(60), 1);
    assert.equal(secondsToMinutes(61), 2);
  });
});

describe("aiCreditsLevel", () => {
  test("unlimited, empty at zero, low under 5, fine from 5", () => {
    assert.equal(aiCreditsLevel(null), "unlimited");
    assert.equal(aiCreditsLevel(0), "empty");
    assert.equal(aiCreditsLevel(0.7), "low");
    assert.equal(aiCreditsLevel(4.9), "low");
    assert.equal(aiCreditsLevel(5), "ok");
    assert.equal(aiCreditsLevel(120), "ok");
  });
});

describe("creditsEquivalent", () => {
  test("rounds down: a photo or a minute must be fully covered", () => {
    assert.equal(creditsEquivalent(3, 1), 3);
    assert.equal(creditsEquivalent(3, 2), 1);
    assert.equal(creditsEquivalent(3, 3), 1);
    assert.equal(creditsEquivalent(0.7, 1), 0);
  });

  test("no unit price, no equivalence", () => {
    assert.equal(creditsEquivalent(10, 0), null);
  });

  test("floating point never steals a unit", () => {
    assert.equal(creditsEquivalent(6, 0.2), 30);
  });
});

describe("aiCreditsAlert", () => {
  const balance = (totalCredits: number | null, hasUsedCredits = true) => ({
    enabled: true,
    totalCredits,
    hasUsedCredits,
  });

  test("low under 5 credits, empty at zero", () => {
    assert.equal(aiCreditsAlert(balance(3)), "low");
    assert.equal(aiCreditsAlert(balance(0)), "empty");
    assert.equal(aiCreditsAlert(balance(12)), null);
  });

  test("no alert without the credit layer, while loading, or with an unlimited plan", () => {
    assert.equal(aiCreditsAlert(undefined), null);
    assert.equal(aiCreditsAlert({ ...balance(0), enabled: false }), null);
    assert.equal(aiCreditsAlert(balance(null)), null);
  });

  test("a newcomer who never spent a credit is not alerted", () => {
    assert.equal(aiCreditsAlert(balance(0, false)), null);
  });
});

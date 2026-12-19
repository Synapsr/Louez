import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { monthlyUsedShare, nextAiCreditsOffer, type AiCreditsOffer } from "./util.ai-credits-offer";

const pro: AiCreditsOffer = { slug: "pro", name: "Pro", monthlyCredits: 50 };
const ultra: AiCreditsOffer = { slug: "ultra", name: "Ultra", monthlyCredits: 200 };

describe("nextAiCreditsOffer", () => {
  test("pay as you go is offered the cheapest plan that includes credits", () => {
    assert.equal(nextAiCreditsOffer(0, [pro, ultra]), pro);
  });
  test("skips a plan that includes no more than the store has", () => {
    assert.equal(nextAiCreditsOffer(0, [{ ...pro, monthlyCredits: 0 }, ultra]), ultra);
    assert.equal(nextAiCreditsOffer(50, [pro, ultra]), ultra);
  });
  test("nothing above the top plan, nothing when no plan includes credits", () => {
    assert.equal(nextAiCreditsOffer(200, [pro, ultra]), null);
    assert.equal(
      nextAiCreditsOffer(0, [
        { ...pro, monthlyCredits: 0 },
        { ...ultra, monthlyCredits: 0 },
      ]),
      null,
    );
  });
  test("nothing for an unlimited allowance", () => {
    assert.equal(nextAiCreditsOffer(null, [pro, ultra]), null);
  });
});

describe("monthlyUsedShare", () => {
  test("used over included, kept between 0 and 1", () => {
    assert.equal(monthlyUsedShare(50, 38), 0.24);
    assert.equal(monthlyUsedShare(50, 0), 1);
    assert.equal(monthlyUsedShare(50, 60), 0);
    assert.equal(monthlyUsedShare(0, 0), 0);
  });
});

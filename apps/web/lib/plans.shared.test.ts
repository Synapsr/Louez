import assert from "node:assert/strict";
import { test } from "node:test";

import {
  PAY_AS_YOU_GO_PLAN,
  SELF_HOSTED_PLAN,
  codePlanPricing,
  findPlanPrice,
  formatPlanPrice,
  withExtraFeatures,
} from "./plans.shared";

// The webhook reads a subscription's plan from its price (plans-for-new-stores L10): the
// plan's own price, in every currency it bills, or one of its earlier ones.

const plans = [
  {
    slug: "pro",
    price: 49,
    stripePrices: { monthly: "price_pro_month", yearly: "price_pro_year" },
    legacyStripePrices: { usd: { monthly: "price_pro_month_usd" } },
  },
  { slug: "ultra", price: 159, stripePrices: { monthly: "price_ultra_month" } },
];

test("a plan's own price maps back to the plan and interval", () => {
  for (const plan of plans) {
    for (const interval of ["monthly", "yearly"] as const) {
      const priceId = plan.stripePrices[interval];
      if (!priceId) continue;
      assert.deepEqual(findPlanPrice(plans, priceId), { plan, interval }, priceId);
    }
  }
});

test("an earlier price still maps to its plan; a price no plan has, to nothing", () => {
  assert.deepEqual(findPlanPrice(plans, "price_pro_month_usd"), {
    plan: plans[0],
    interval: "monthly",
  });
  assert.equal(findPlanPrice(plans, "price_unknown"), null);
});

test("plan prices read 49€ and $49 as always, and the locale's format in another currency", () => {
  assert.equal(formatPlanPrice(49, "eur", "en"), "49€");
  assert.equal(formatPlanPrice(49, "usd", "fr"), "$49");
  assert.equal(formatPlanPrice(39, "gbp", "en"), "£39");
  assert.equal(formatPlanPrice(69, "cad", "en"), "CA$69");
  assert.equal(formatPlanPrice(45.5, "chf", "en"), "CHF 45.50");
  assert.equal(formatPlanPrice(10, "zzzz", "en"), "10 ZZZZ");
});

test("without Stripe, the plans sell in EUR at the code's amounts, ten months a year", () => {
  assert.deepEqual(codePlanPricing([...plans, { slug: "free", price: 0 }]), {
    currency: "eur",
    amounts: { pro: { monthly: 49, yearly: 490 }, ultra: { monthly: 159, yearly: 1590 } },
  });
});

test("a store's extra features are switched on and listed, in PlanFeatures order", () => {
  const plan = withExtraFeatures(PAY_AS_YOU_GO_PLAN, ["multiStoreDashboard", "aiPhone"]);
  assert.deepEqual(plan.extraFeatures, ["aiPhone", "multiStoreDashboard"]);
  assert.equal(plan.features.aiPhone, true);
  assert.equal(plan.features.multiStoreDashboard, true);
  assert.equal(plan.features.whiteLabel, false);
  assert.equal(plan.slug, "pay_as_you_go");
  // The plan itself is left as it was.
  assert.equal(PAY_AS_YOU_GO_PLAN.features.aiPhone, false);
});

test("a feature the plan has, a limit or an unknown key is not an extra feature", () => {
  const plan = withExtraFeatures(PAY_AS_YOU_GO_PLAN, [
    "reviewBooster",
    "maxSmsPerMonth",
    "unknownFeature",
    "constructor",
    "reviewBoosterAutomation",
    "reviewBoosterAutomation",
  ]);
  assert.deepEqual(plan.extraFeatures, ["reviewBoosterAutomation"]);
  assert.equal(plan.features.maxSmsPerMonth, 0);
  assert.deepEqual(
    { ...plan.features, reviewBoosterAutomation: false },
    PAY_AS_YOU_GO_PLAN.features,
  );
});

test("without extra features, or on a plan that has them all, the plan is unchanged", () => {
  assert.deepEqual(withExtraFeatures(PAY_AS_YOU_GO_PLAN, []), {
    ...PAY_AS_YOU_GO_PLAN,
    extraFeatures: [],
  });
  assert.deepEqual(withExtraFeatures(SELF_HOSTED_PLAN, ["aiPhone", "multiStoreDashboard"]), {
    ...SELF_HOSTED_PLAN,
    extraFeatures: [],
  });
});

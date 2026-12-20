import assert from "node:assert/strict";
import { test } from "node:test";

import {
  type PlanRow,
  getStorePlan,
  planInForce,
  planInForceSlug,
  storePlanOfRow,
} from "./plan-limits";
import { PAY_AS_YOU_GO_PLAN, SELF_HOSTED_PLAN, SMS_TOPUP_PRICING, getPlan } from "./plans";

// When a Louez plan is in force on a store's row (louez-billing docs/api, README §8.7):
// the rule the store snapshot sends, beside the plan getStorePlan gives.

const PRO_IN_FORCE: PlanRow = {
  billingMode: "subscription",
  planSlug: "pro",
  status: "active",
  stripeSubscriptionId: "sub_test",
};

test("no plan is in force without a row, on pay-as-you-go or once cancelled", () => {
  assert.equal(planInForce(null), false);
  assert.equal(planInForce(undefined), false);
  assert.equal(planInForce({ ...PRO_IN_FORCE, billingMode: "pay_as_you_go" }), false);
  assert.equal(planInForce({ ...PRO_IN_FORCE, status: "cancelled" }), false);
});

test("no plan is in force with a slug Louez does not know or no Stripe subscription", () => {
  for (const planSlug of ["pay_as_you_go", "start", "enterprise"]) {
    assert.equal(planInForce({ ...PRO_IN_FORCE, planSlug }), false, planSlug);
  }
  assert.equal(planInForce({ ...PRO_IN_FORCE, stripeSubscriptionId: null }), false);
  assert.equal(planInForce({ ...PRO_IN_FORCE, stripeSubscriptionId: "" }), false);
});

test("a plan is in force while active, trialing or past due", () => {
  for (const planSlug of ["pro", "ultra"]) {
    for (const status of ["active", "trialing", "past_due"] as const) {
      assert.equal(
        planInForce({ ...PRO_IN_FORCE, planSlug, status }),
        true,
        `${planSlug} ${status}`,
      );
    }
  }
});

test("on every row with a Stripe subscription id, it agrees with getStorePlan", () => {
  for (const billingMode of ["subscription", "pay_as_you_go"] as const) {
    for (const status of ["active", "trialing", "past_due", "cancelled"] as const) {
      for (const planSlug of ["pro", "ultra", "pay_as_you_go", "start"]) {
        const row: PlanRow = { billingMode, planSlug, status, stripeSubscriptionId: "sub_test" };
        const paidPlan = storePlanOfRow(row).slug !== "pay_as_you_go";
        assert.equal(planInForce(row), paidPlan, `${billingMode} ${status} ${planSlug}`);
      }
    }
  }
  // Without one, an admin's subscription billing gives the plan's limits, not a plan in force.
  const adminSet = { ...PRO_IN_FORCE, stripeSubscriptionId: null };
  assert.equal(storePlanOfRow(adminSet).slug, "pro");
  assert.equal(planInForce(adminSet), false);
});

test("the plan in force is its slug, or null: a status that keeps it in force does not change it", () => {
  assert.equal(planInForceSlug(PRO_IN_FORCE), "pro");
  assert.equal(planInForceSlug({ ...PRO_IN_FORCE, status: "past_due" }), "pro");
  assert.equal(planInForceSlug({ ...PRO_IN_FORCE, planSlug: "ultra" }), "ultra");
  assert.equal(planInForceSlug({ ...PRO_IN_FORCE, status: "cancelled" }), null);
  assert.equal(planInForceSlug({ ...PRO_IN_FORCE, stripeSubscriptionId: null }), null);
  assert.equal(planInForceSlug(undefined), null);
});

test("V3 pricing limits, SMS top-up rates and feature gates across Pay-as-you-go, Pro, Ultra and Self-hosted", () => {
  assert.deepEqual(SMS_TOPUP_PRICING, {
    pro: 12,
    ultra: 7,
    pay_as_you_go: 12,
  });

  // Cloud pay-as-you-go: unlimited volume, 0 included SMS/AI credits, passive Google reviews only.
  assert.equal(PAY_AS_YOU_GO_PLAN.features.maxProducts, null);
  assert.equal(PAY_AS_YOU_GO_PLAN.features.maxReservationsPerMonth, null);
  assert.equal(PAY_AS_YOU_GO_PLAN.features.maxCustomers, null);
  assert.equal(PAY_AS_YOU_GO_PLAN.features.maxCollaborators, null);
  assert.equal(PAY_AS_YOU_GO_PLAN.features.maxSmsPerMonth, 0);
  assert.equal(PAY_AS_YOU_GO_PLAN.features.aiCreditsPerMonth, 0);
  assert.equal(PAY_AS_YOU_GO_PLAN.features.reviewBooster, true);
  assert.equal(PAY_AS_YOU_GO_PLAN.features.reviewBoosterAutomation, false);
  assert.equal(PAY_AS_YOU_GO_PLAN.features.aiPhone, false);
  assert.equal(PAY_AS_YOU_GO_PLAN.features.customDomain, false);
  assert.equal(PAY_AS_YOU_GO_PLAN.features.whiteLabel, false);
  assert.equal(PAY_AS_YOU_GO_PLAN.features.multiStoreDashboard, false);
  assert.equal(PAY_AS_YOU_GO_PLAN.features.prioritySupport, false);
  assert.equal(PAY_AS_YOU_GO_PLAN.features.phoneSupport, false);

  // Pro: unlimited products & customers, 100 rentals/mo, 2 collaborators, custom domain & automated reviews, no AI phone.
  const pro = getPlan("pro");
  assert.ok(pro);
  assert.equal(pro.price, 49);
  assert.equal(pro.features.maxProducts, null);
  assert.equal(pro.features.maxCustomers, null);
  assert.equal(pro.features.maxReservationsPerMonth, 100);
  assert.equal(pro.features.maxCollaborators, 2);
  assert.equal(pro.features.maxSmsPerMonth, 50);
  assert.equal(pro.features.customDomain, true);
  assert.equal(pro.features.reviewBooster, true);
  assert.equal(pro.features.reviewBoosterAutomation, true);
  assert.equal(pro.features.aiPhone, false);
  assert.equal(pro.features.whiteLabel, false);
  assert.equal(pro.features.multiStoreDashboard, false);
  assert.equal(pro.features.prioritySupport, false);
  assert.equal(pro.features.phoneSupport, false);

  // Ultra: unlimited volumes, 500 SMS/mo, AI phone, white label, consolidated multi-store & priority/phone support.
  const ultra = getPlan("ultra");
  assert.ok(ultra);
  assert.equal(ultra.price, 159);
  assert.equal(ultra.features.maxProducts, null);
  assert.equal(ultra.features.maxReservationsPerMonth, null);
  assert.equal(ultra.features.maxCustomers, null);
  assert.equal(ultra.features.maxCollaborators, null);
  assert.equal(ultra.features.maxSmsPerMonth, 500);
  assert.equal(ultra.features.customDomain, true);
  assert.equal(ultra.features.reviewBooster, true);
  assert.equal(ultra.features.reviewBoosterAutomation, true);
  assert.equal(ultra.features.aiPhone, true);
  assert.equal(ultra.features.whiteLabel, true);
  assert.equal(ultra.features.multiStoreDashboard, true);
  assert.equal(ultra.features.prioritySupport, true);
  assert.equal(ultra.features.phoneSupport, true);
  assert.equal(ultra.features.dedicatedManager, false);

  // Self-hosted: all limits null and all product features unlocked.
  assert.equal(SELF_HOSTED_PLAN.features.maxProducts, null);
  assert.equal(SELF_HOSTED_PLAN.features.maxSmsPerMonth, null);
  assert.equal(SELF_HOSTED_PLAN.features.aiPhone, true);
  assert.equal(SELF_HOSTED_PLAN.features.reviewBoosterAutomation, true);
  assert.equal(SELF_HOSTED_PLAN.features.customDomain, true);
  assert.equal(SELF_HOSTED_PLAN.features.whiteLabel, true);
  assert.equal(SELF_HOSTED_PLAN.features.multiStoreDashboard, true);
});

/** A database that answers getStorePlan's one read with `rows`. */
function planRows(
  rows: Array<{
    subscription: Pick<PlanRow, "billingMode" | "planSlug" | "status"> | null;
    extraFeature: string | null;
  }>,
) {
  const where = async () => rows;
  const leftJoin = () => ({ leftJoin: () => ({ where }) });
  return { select: () => ({ from: () => ({ leftJoin }) }) } as unknown as Parameters<
    typeof getStorePlan
  >[1];
}

/** Runs `check` with LOUEZ_BILLING set to `mode`, then puts it back. */
async function withBilling(mode: "cloud" | "off", check: () => Promise<void>) {
  const billing = process.env.LOUEZ_BILLING;
  process.env.LOUEZ_BILLING = mode;
  try {
    await check();
  } finally {
    if (billing === undefined) delete process.env.LOUEZ_BILLING;
    else process.env.LOUEZ_BILLING = billing;
  }
}

test("getStorePlan switches on the store's extra features, whatever its plan", () =>
  withBilling("cloud", async () => {
    // No subscription row: pay-as-you-go, two extra features and a key the app ignores.
    const payg = await getStorePlan(
      "store",
      planRows([
        { subscription: null, extraFeature: "aiPhone" },
        { subscription: null, extraFeature: "notAFeature" },
        { subscription: null, extraFeature: "reviewBoosterAutomation" },
      ]),
    );
    assert.equal(payg.slug, "pay_as_you_go");
    assert.deepEqual(payg.extraFeatures, ["reviewBoosterAutomation", "aiPhone"]);
    assert.equal(payg.features.aiPhone, true);
    assert.equal(payg.features.reviewBoosterAutomation, true);
    assert.equal(payg.features.multiStoreDashboard, false);

    // On Pro the automation is the plan's own; the AI phone stays an extra feature.
    const pro = { billingMode: "subscription", planSlug: "pro", status: "active" } as const;
    const onPro = await getStorePlan(
      "store",
      planRows([
        { subscription: pro, extraFeature: "aiPhone" },
        { subscription: pro, extraFeature: "reviewBoosterAutomation" },
      ]),
    );
    assert.equal(onPro.slug, "pro");
    assert.deepEqual(onPro.extraFeatures, ["aiPhone"]);
    assert.equal(onPro.features.aiPhone, true);

    // Without any: the plan as it is.
    const plain = await getStorePlan(
      "store",
      planRows([{ subscription: pro, extraFeature: null }]),
    );
    assert.deepEqual(plain, { ...getPlan("pro"), extraFeatures: [] });
  }));

test("without platform billing every store gets the self-hosted plan and no extra feature", () =>
  withBilling("off", async () => {
    const plan = await getStorePlan(
      "store",
      planRows([{ subscription: null, extraFeature: "aiPhone" }]),
    );
    assert.deepEqual(plan, { ...SELF_HOSTED_PLAN, extraFeatures: [] });
  }));

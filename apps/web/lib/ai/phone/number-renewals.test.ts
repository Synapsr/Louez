import assert from "node:assert/strict";
import { mock, test } from "node:test";

const now = new Date("2026-12-20T12:00:00Z");
const due = new Date("2026-12-19T12:00:00Z");
const next = new Date("2027-01-19T12:00:00Z");
const bindings = [due, next, null].map((nextRenewalAt, index) => ({
  id: String(index),
  storeId: "store",
  nextRenewalAt,
  createdAt: due,
}));
const set = mock.fn((_values: Record<string, unknown>) => ({ where: async () => {} }));
const unexpected = () => {
  throw new Error("unexpected billing or provider operation");
};
const db = {
  select: () => ({ from: () => ({ where: async () => bindings }) }),
  query: { stores: { findFirst: async () => ({ id: "store" }) } },
  update: () => ({ set }),
};
mock.module("@louez/db", {
  namedExports: { db, stores: {}, storePhoneNumbers: {}, storeMembers: {}, users: {} },
});
mock.module("@/lib/plan-limits", {
  namedExports: { getStorePlan: async () => ({ features: { aiPhone: false } }) },
});
mock.module("@/lib/ai/phone/number-billing", {
  namedExports: {
    isNumberRentalEnabled: () => true,
    addOneMonthClamped: () => next,
    debitNumberRental: unexpected,
    hasNumberRentalFunds: unexpected,
  },
});
mock.module("@/lib/ai/phone/number-release", {
  namedExports: { releaseNumberBinding: unexpected, switchVoiceAgentOffWithoutNumber: unexpected },
});
mock.module("@/lib/ai/advisor/auto-topup", { namedExports: { maybeTriggerAutoTopup: unexpected } });
mock.module("@/lib/ai/pricing", { namedExports: { getNumberRentalCredits: unexpected } });
mock.module("@/lib/email/send", { namedExports: { sendVoiceNumberBillingEmail: unexpected } });
mock.module("@/lib/email/i18n", { namedExports: { getLocaleFromCountry: unexpected } });
mock.module("@/lib/evlog", { namedExports: { log: { error: unexpected } } });

test("excluded numbers stay bound without billing, and only overdue cycles advance", async () => {
  const { processVoiceNumberRenewals } = await import("./number-renewals");
  const result = await processVoiceNumberRenewals(now);
  assert.ok("excludedByPlan" in result);
  assert.equal(result.excludedByPlan, 3);
  assert.equal(result.errors, 0);
  assert.equal(set.mock.callCount(), 1);
  assert.deepEqual(set.mock.calls[0]?.arguments[0], {
    nextRenewalAt: next,
    renewalWarnedAt: null,
    renewalFailedAt: null,
    renewalRemindedAt: null,
    updatedAt: now,
  });
});

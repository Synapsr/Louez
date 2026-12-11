import assert from "node:assert/strict";
import { test } from "node:test";

import {
  updateCustomerPreferenceInputSchema,
  updateCustomerTemplateInputSchema,
} from "./notifications";

test("the partial return's receipt is turned on or off by e-mail, never by SMS", () => {
  const preference = (channel: "email" | "sms", enabled: boolean) =>
    updateCustomerPreferenceInputSchema.safeParse({
      eventType: "customer_partial_return",
      channel,
      enabled,
    }).success;
  assert.equal(preference("email", true), true);
  assert.equal(preference("email", false), true);
  assert.equal(preference("sms", false), true);
  assert.equal(preference("sms", true), false);
  // Every other event keeps its SMS.
  assert.equal(
    updateCustomerPreferenceInputSchema.safeParse({
      eventType: "customer_reservation_cancelled",
      channel: "sms",
      enabled: true,
    }).success,
    true,
  );
});

test("the partial return's template takes a subject and a message, never an SMS text", () => {
  const template = (smsMessage?: string) =>
    updateCustomerTemplateInputSchema.safeParse({
      eventType: "customer_partial_return",
      template: { subject: "Return #{number}", emailMessage: "Thanks", smsMessage },
    }).success;
  assert.equal(template(), true);
  assert.equal(template("{storeName} #{number}"), false);
});

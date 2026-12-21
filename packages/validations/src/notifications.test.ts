import assert from "node:assert/strict";
import { test } from "node:test";

import {
  registerNativePushSchema,
  unregisterNativePushSchema,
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

test("native registration accepts both Expo token prefixes and trims optional metadata", () => {
  for (const prefix of ["Expo", "Exponent"]) {
    const input = {
      token: `${prefix}PushToken[abc-XYZ_123]`,
      installationId: "phone-01",
      platform: "ios",
      deviceName: null,
      appVersion: "1.2",
      locale: " fr-FR ",
    };
    assert.deepEqual(registerNativePushSchema.parse(input), { ...input, locale: "fr-FR" });
  }
});

test("native registration rejects malformed tokens, unsupported devices and oversized metadata", () => {
  const input = {
    token: "ExpoPushToken[12345678]",
    installationId: "phone-01",
    platform: "android",
    appVersion: "1",
  };
  assert.equal(registerNativePushSchema.safeParse(input).success, true);
  for (const invalid of [
    { token: "ExpoPushToken[1234567]" },
    { token: "ExpoPushToken[abc defgh]" },
    { token: "ExpoPushToken[12345678]extra" },
    { token: `ExpoPushToken[${"a".repeat(201)}]` },
    { platform: "web" },
    { deviceName: "x".repeat(121) },
    { appVersion: "x".repeat(33) },
    { locale: "x".repeat(17) },
  ]) {
    assert.equal(registerNativePushSchema.safeParse({ ...input, ...invalid }).success, false);
  }
  for (const installationId of ["short", "phone/01", "a".repeat(65)]) {
    assert.equal(registerNativePushSchema.safeParse({ ...input, installationId }).success, false);
    assert.equal(unregisterNativePushSchema.safeParse({ installationId }).success, false);
  }
  assert.equal(
    unregisterNativePushSchema.safeParse({ installationId: "a".repeat(64) }).success,
    true,
  );
});

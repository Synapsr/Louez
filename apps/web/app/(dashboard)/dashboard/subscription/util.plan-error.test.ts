import assert from "node:assert/strict";
import test from "node:test";

import { subscriptionErrors } from "@louez/api/contracts/subscriptions";
import { demoStoreRefusal } from "@louez/api/platform/demo-store-policy";
import { nativeAppPurchaseRefusal } from "@louez/api/platform/native-app-policy";
import { platformErrors } from "@louez/api/platform/errors";

import messages from "@/messages/en.json";

import { planErrorText } from "./util.plan-error";

// What the plan pages say of each refusal, in the words the owner reads.

const { errors } = messages;
const translator = Object.assign((key: string) => Reflect.get(errors, key), {
  has: (key: string) => typeof Reflect.get(errors, key) === "string",
});
const said = (error: unknown) => planErrorText(error, () => "The offer changed", translator);

test("each refusal of a plan action is said in its own words", () => {
  const cases = [
    [subscriptionErrors.offerChanged(), "The offer changed"],
    [subscriptionErrors.unsupported(), errors.unsupportedOperation],
    [subscriptionErrors.paymentFailed(), errors.planPaymentFailed],
    [subscriptionErrors.paymentConfirmationRequired(), errors.planPaymentConfirmationRequired],
    [subscriptionErrors.noPaymentMethod(), errors.planNoPaymentMethod],
    [subscriptionErrors.changeNoLongerPending(), errors.planChangeNoLongerPending],
    [platformErrors.permissionDenied("billing:write"), errors.permissionDenied],
    [demoStoreRefusal(), errors.demoStoreActionDisabled],
    [nativeAppPurchaseRefusal(), errors.nativeAppPurchaseUnavailable],
  ] as const;
  for (const [error, text] of cases) assert.equal(said(error), text);
});

test("an unexpected failure, never its own message", () => {
  assert.equal(said(new Error("No such price: 'price_secret'")), errors.generic);
});

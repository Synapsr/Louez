import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import * as nodeModule from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { after, beforeEach, describe, test } from "node:test";

import Stripe from "stripe";

import type { DepositAuthorizationRequest } from "./deposit-hold-stripe";

// The store's deposit authorization as Stripe answers it, Stripe's client replaced. An
// account the platform has no access to any more (one the store left, gone from the
// platform) makes nothing of the request: it is a refusal, which closes a new attempt
// and fails the deposit, never an unknown that would keep it open. Any other failure is
// what `classifyStripeFailure` says it is.

const directory = mkdtempSync(join(tmpdir(), "louez-deposit-authorize-"));
const stubPath = join(directory, "client.cjs");
writeFileSync(stubPath, "module.exports = globalThis.__louezDepositAuthorizeClient;");
after(() => rmSync(directory, { recursive: true }));

let failure: unknown = null;
Reflect.set(globalThis, "__louezDepositAuthorizeClient", {
  stripe: {
    paymentIntents: {
      create: async () => {
        throw failure;
      },
    },
  },
});

Reflect.get(
  nodeModule,
  "registerHooks",
)({
  resolve(
    specifier: string,
    context: { parentURL?: string },
    next: (specifier: string, context: unknown) => unknown,
  ) {
    if (
      specifier === "@/lib/stripe/client" &&
      context.parentURL?.endsWith("/lib/reservations/deposit-hold-stripe.ts")
    ) {
      return { url: pathToFileURL(stubPath).href, shortCircuit: true };
    }
    return next(specifier, context);
  },
});

const request: DepositAuthorizationRequest = {
  accountId: "acct_left",
  attemptId: "attempt_1",
  customerId: "cus_1",
  paymentMethodId: "pm_card",
  amountMinor: 5000,
  currency: "EUR",
  reservationId: "res_1",
  reservationNumber: "R-1",
  customerName: "Ada Lovelace",
};

describe("stripeDepositHold.authorize", () => {
  beforeEach(() => {
    failure = null;
  });

  test("an account the platform cannot reach is a refusal that made nothing, its key unnamed", async () => {
    const { stripeDepositHold } = await import("./deposit-hold-stripe");
    failure = new Stripe.errors.StripePermissionError({
      type: "invalid_request_error",
      code: "account_invalid",
      statusCode: 403,
      message:
        "The provided key 'sk_test_****abcd' does not have access to account 'acct_left' (or that account does not exist).",
    });
    const answer = await stripeDepositHold.authorize(request, "deposit-hold:attempt_1");
    assert.equal(answer.kind, "refused");
    assert.ok(answer.kind === "refused");
    assert.equal(answer.paymentIntentId, null);
    assert.doesNotMatch(answer.message, /sk_test/);
  });

  test("a card Stripe no longer knows is a refusal; a 403 without account_invalid tells nothing", async () => {
    const { stripeDepositHold } = await import("./deposit-hold-stripe");
    failure = new Stripe.errors.StripeInvalidRequestError({
      type: "invalid_request_error",
      code: "resource_missing",
      statusCode: 404,
      message: "No such PaymentMethod: 'pm_card'",
    });
    assert.equal((await stripeDepositHold.authorize(request, "k")).kind, "refused");

    failure = new Stripe.errors.StripePermissionError({
      type: "invalid_request_error",
      statusCode: 403,
      message: "The provided key does not have the required permissions.",
    });
    assert.equal((await stripeDepositHold.authorize(request, "k")).kind, "indeterminate");
  });
});

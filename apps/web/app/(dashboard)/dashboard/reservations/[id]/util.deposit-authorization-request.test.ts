import assert from "node:assert/strict";
import { test } from "node:test";

import { ORPCError } from "@orpc/client";

import {
  depositAuthorizationRequestOf,
  depositHoldStripeCauseOf,
} from "./util.deposit-authorization-request";

test("a refused hold's new authorization is read from its error, and from no other", () => {
  const request = {
    fallbackLinkSent: false,
    authorizationUrl: "https://shop.example.test/authorize-deposit/res_1?token=abc",
  };
  assert.deepEqual(
    depositAuthorizationRequestOf(
      new ORPCError("BAD_REQUEST", {
        message: "errors.stripe.authorizationFailed",
        data: { depositAuthorizationRequest: request },
      }),
    ),
    request,
  );
  assert.equal(
    depositAuthorizationRequestOf(
      new ORPCError("BAD_REQUEST", { message: "errors.stripe.authorizationFailed" }),
    ),
    null,
  );
  assert.equal(
    depositAuthorizationRequestOf(
      new ORPCError("BAD_REQUEST", {
        data: { depositAuthorizationRequest: { fallbackLinkSent: true, authorizationUrl: "nope" } },
      }),
    ),
    null,
  );
  assert.equal(depositAuthorizationRequestOf(new Error("errors.generic")), null);
});

test("a refused hold's Stripe codes are read from its error, as analytics properties", () => {
  const stripeCause = {
    code: "card_declined",
    declineCode: "insufficient_funds",
    intentStatus: "requires_payment_method",
  };
  assert.deepEqual(
    depositHoldStripeCauseOf(
      new ORPCError("BAD_REQUEST", {
        message: "errors.stripe.authorizationFailed",
        data: { stripeCause },
      }),
    ),
    {
      stripe_code: "card_declined",
      decline_code: "insufficient_funds",
      intent_status: "requires_payment_method",
    },
  );
  assert.deepEqual(
    depositHoldStripeCauseOf(
      new ORPCError("BAD_REQUEST", { message: "errors.stripe.authorizationFailed" }),
    ),
    {},
  );
  assert.deepEqual(depositHoldStripeCauseOf(new Error("errors.generic")), {});
});

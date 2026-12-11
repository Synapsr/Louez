import assert from "node:assert/strict";
import { test } from "node:test";

import { ORPCError } from "@orpc/client";

import { depositAuthorizationRequestOf } from "./util.deposit-authorization-request";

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

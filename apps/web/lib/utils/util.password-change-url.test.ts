import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { afterPasswordSignIn, changePasswordUrl, internalPath } from "./util.password-change-url";

// Where the mandatory password change sends the user back: a path of this app,
// an OAuth authorization request included, and never another site.

const AUTHORIZE =
  "/api/auth/oauth2/authorize?client_id=client.example&redirect_uri=https%3A%2F%2Fclient.example%2Fcallback&scope=openid+profile&state=a.b-c&code_challenge=x_y";

const returnParam = (url: string) =>
  new URL(url, "https://app.test").searchParams.get("callbackUrl");

describe("internalPath", () => {
  test("keeps a path of this app as it is", () => {
    for (const path of ["/dashboard", "/dashboard/reservations?status=pending#top", AUTHORIZE]) {
      assert.equal(internalPath(path), path);
    }
  });

  test("refuses anything that leaves the app", () => {
    for (const value of [
      "https://attacker.example/dashboard",
      "//attacker.example/dashboard",
      "/\\attacker.example/dashboard",
      "/\t/attacker.example",
      "javascript:alert(1)",
      "dashboard",
      "",
      null,
      undefined,
    ]) {
      assert.equal(internalPath(value), null, String(value));
    }
  });
});

describe("changePasswordUrl", () => {
  test("carries a path of this app, the authorization request intact", () => {
    assert.equal(returnParam(changePasswordUrl(AUTHORIZE)), AUTHORIZE);
    assert.equal(returnParam(changePasswordUrl("/dashboard/settings")), "/dashboard/settings");
  });

  test("drops any other destination", () => {
    assert.equal(changePasswordUrl("https://attacker.example"), "/change-password");
    assert.equal(changePasswordUrl("//attacker.example"), "/change-password");
    assert.equal(changePasswordUrl(null), "/change-password");
  });
});

describe("afterPasswordSignIn", () => {
  test("an account on a temporary password goes to the change, then where it was going", () => {
    const next = afterPasswordSignIn({ user: { mustChangePassword: true } }, AUTHORIZE);
    assert.equal(new URL(next, "https://app.test").pathname, "/change-password");
    assert.equal(returnParam(next), AUTHORIZE);
  });

  test("an external destination is not carried through the change", () => {
    assert.equal(
      afterPasswordSignIn({ user: { mustChangePassword: true } }, "https://shop.app.test/"),
      "/change-password",
    );
  });

  test("any other sign-in goes straight where it was going", () => {
    assert.equal(
      afterPasswordSignIn({ user: { mustChangePassword: false } }, AUTHORIZE),
      AUTHORIZE,
    );
    assert.equal(afterPasswordSignIn({ user: {} }, "/dashboard"), "/dashboard");
    assert.equal(afterPasswordSignIn(null, "/dashboard"), "/dashboard");
  });
});

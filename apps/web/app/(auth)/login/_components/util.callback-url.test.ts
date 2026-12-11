import assert from "node:assert/strict";
import { test } from "node:test";

import { afterPasswordSignIn } from "@/lib/utils/util.password-change-url";
import { internalPath } from "@/lib/utils/util.url";

import { signInCallbackUrl } from "./util.callback-url";

// The whole way an OAuth authorization takes through a temporary password:
// the sign-in page's query, the password sign-in, the password change page,
// and back to the authorization request, exactly.

const APP_URL = "https://louez.example.com";
const AUTHORIZE =
  "/api/auth/oauth2/authorize?client_id=client.example&redirect_uri=https%3A%2F%2Fclient.example%2Fcallback&scope=openid+profile&state=a.b-c&code_challenge=x_y";

/** Where the password change page goes once the password is saved. */
const afterChange = (changePasswordUrl: string) =>
  internalPath(new URL(changePasswordUrl, APP_URL).searchParams.get("callbackUrl")) ?? "/dashboard";

const throughTheChange = (login: URLSearchParams) => {
  const destination = signInCallbackUrl(login, APP_URL);
  const next = afterPasswordSignIn({ user: { mustChangePassword: true } }, destination);
  assert.equal(new URL(next, APP_URL).pathname, "/change-password");
  return { destination, resumed: afterChange(next) };
};

test("/login?callbackUrl=<authorization> resumes that authorization after the change", () => {
  const { destination, resumed } = throughTheChange(
    new URLSearchParams({ callbackUrl: AUTHORIZE }),
  );
  assert.equal(destination, AUTHORIZE);
  assert.equal(resumed, AUTHORIZE);
});

test("the authorization server's own sign-in redirect resumes its request too", () => {
  const login = new URLSearchParams({
    client_id: "client.example",
    redirect_uri: "https://client.example/callback",
    response_type: "code",
    scope: "openid profile",
    state: "a.b-c",
    prompt: "login",
    sig: "signature",
    exp: "1",
  });
  const { destination, resumed } = throughTheChange(login);
  assert.equal(new URL(destination, APP_URL).pathname, "/api/auth/oauth2/authorize");
  assert.equal(resumed, destination);
});

test("a callback to another site ends on the dashboard, never there", () => {
  for (const callbackUrl of [
    "/a/..//evil.example",
    "//evil.example",
    "/\\evil.example",
    "https://evil.example",
  ]) {
    const { resumed } = throughTheChange(new URLSearchParams({ callbackUrl }));
    assert.equal(resumed, "/dashboard", callbackUrl);
  }
});

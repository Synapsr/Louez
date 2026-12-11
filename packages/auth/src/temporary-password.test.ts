import assert from "node:assert/strict";
import { test } from "node:test";

import { isOpenWhilePasswordChangeRequired, isPasswordlessSignIn } from "./temporary-password";

// Which auth routes a session still on a temporary password may call, and
// which sign-ins retire that password. Exact paths: a prefix would open
// `/email-otp/change-email` with `/email-otp/reset-password`.

test("a session waiting on its password change reads itself, signs out and changes it", () => {
  for (const path of ["/get-session", "/sign-out", "/change-password"]) {
    assert.equal(isOpenWhilePasswordChangeRequired(path), true, path);
  }
});

test("the sign-in and recovery routes stay open: they act on no session", () => {
  for (const path of [
    "/sign-in/email",
    "/sign-in/email-otp",
    "/sign-in/social",
    "/callback/:id",
    "/magic-link/verify",
    "/passkey/verify-authentication",
    "/email-otp/send-verification-otp",
    "/email-otp/request-password-reset",
    "/email-otp/reset-password",
  ]) {
    assert.equal(isOpenWhilePasswordChangeRequired(path), true, path);
  }
});

test("every route that acts on the session is closed, new sign-in methods included", () => {
  for (const path of [
    "/update-user",
    "/change-email",
    "/email-otp/change-email",
    "/email-otp/request-email-change",
    "/link-social",
    "/list-accounts",
    "/list-sessions",
    "/revoke-other-sessions",
    "/delete-user",
    "/passkey/generate-register-options",
    "/passkey/verify-registration",
    "/oauth2/authorize",
    "/oauth2/consent",
    "/verify-password",
  ]) {
    assert.equal(isOpenWhilePasswordChangeRequired(path), false, path);
  }
});

test("only a sign-in without the password retires it, never the password sign-in", () => {
  for (const path of [
    "/sign-in/email-otp",
    "/magic-link/verify",
    "/callback/:id",
    "/sign-in/social",
    "/passkey/verify-authentication",
  ]) {
    assert.equal(isPasswordlessSignIn(path), true, path);
    assert.equal(isOpenWhilePasswordChangeRequired(path), true, path);
  }
  for (const path of ["/sign-in/email", "/sign-up/email", "/change-password", "/get-session"]) {
    assert.equal(isPasswordlessSignIn(path), false, path);
  }
});

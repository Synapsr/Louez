import assert from "node:assert/strict";
import { test } from "node:test";

import { shouldRememberLoginMethod } from "./last-login-method";

test("a demo store's server sign-in is not remembered", () => {
  assert.equal(
    shouldRememberLoginMethod({
      path: "/sign-in/email",
      body: { email: "visiteur-abc123@demo.example", password: "x" },
    }),
    false,
  );
});

test("a person's own e-mail and password sign-in is remembered", () => {
  assert.equal(
    shouldRememberLoginMethod({ path: "/sign-in/email", body: { email: "loueur@example.com" } }),
    true,
  );
});

test("every other method is remembered", () => {
  assert.equal(shouldRememberLoginMethod({ path: "/callback/google" }), true);
  assert.equal(shouldRememberLoginMethod({ path: "/passkey/verify-authentication" }), true);
  assert.equal(
    shouldRememberLoginMethod({ path: "/sign-in/email-otp", body: { email: "a@demo.example" } }),
    true,
  );
});

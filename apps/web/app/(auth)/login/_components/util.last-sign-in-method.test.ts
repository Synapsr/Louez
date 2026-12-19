import assert from "node:assert/strict";
import { describe, test } from "node:test";

import type { SignInMethods } from "./sign-in-methods";
import {
  lastMethodOffered,
  parseLastLoginMethod,
  resolveInitialLoginStep,
} from "./util.last-sign-in-method";

const platform: SignInMethods = {
  password: "secondary",
  emailOtp: true,
  google: true,
};
const standalone: SignInMethods = {
  password: "primary",
  emailOtp: true,
  google: false,
};

describe("parseLastLoginMethod", () => {
  test("reads every value Better Auth writes", () => {
    assert.equal(parseLastLoginMethod("email-otp"), "emailOtp");
    assert.equal(parseLastLoginMethod("magic-link"), "emailOtp");
    assert.equal(parseLastLoginMethod("email"), "password");
    assert.equal(parseLastLoginMethod("google"), "google");
    assert.equal(parseLastLoginMethod("passkey"), "passkey");
  });

  test("reads nothing from an unknown or missing value", () => {
    assert.equal(parseLastLoginMethod("siwe"), null);
    assert.equal(parseLastLoginMethod(""), null);
    assert.equal(parseLastLoginMethod(undefined), null);
    assert.equal(parseLastLoginMethod(null), null);
  });
});

describe("lastMethodOffered", () => {
  test("drops a method the instance no longer offers", () => {
    assert.equal(lastMethodOffered(standalone, "google"), null);
    assert.equal(lastMethodOffered({ ...platform, password: false }, "password"), null);
    assert.equal(lastMethodOffered({ ...standalone, emailOtp: false }, "emailOtp"), null);
  });

  test("keeps one it still offers, and a passkey", () => {
    assert.equal(lastMethodOffered(platform, "google"), "google");
    assert.equal(lastMethodOffered(standalone, "passkey"), "passkey");
  });
});

describe("resolveInitialLoginStep", () => {
  test("opens /login on the e-mail step on the platform by default", () => {
    assert.equal(resolveInitialLoginStep("login", platform, null), "email");
  });

  test("opens /login on the password step on a standalone instance by default", () => {
    assert.equal(resolveInitialLoginStep("login", standalone, null), "password");
  });

  test("reopens the form-based method used last time", () => {
    assert.equal(resolveInitialLoginStep("login", platform, "password"), "password");
    assert.equal(resolveInitialLoginStep("login", standalone, "emailOtp"), "email");
  });

  test("leaves the default for Google and a passkey", () => {
    for (const last of ["google", "passkey"] as const) {
      assert.equal(resolveInitialLoginStep("login", platform, last), "email");
      assert.equal(resolveInitialLoginStep("login", standalone, last), "password");
    }
  });

  test("ignores a remembered e-mail code the instance can no longer send", () => {
    assert.equal(
      resolveInitialLoginStep("login", { ...standalone, emailOtp: false }, "emailOtp"),
      "password",
    );
  });

  test("ignores a remembered password where passwords are off", () => {
    assert.equal(
      resolveInitialLoginStep("login", { ...platform, password: false }, "password"),
      "email",
    );
  });

  test("opens /signup on the instance's way to create an account", () => {
    assert.equal(resolveInitialLoginStep("signup", platform, "password"), "email");
    assert.equal(resolveInitialLoginStep("signup", standalone, "emailOtp"), "password");
  });
});

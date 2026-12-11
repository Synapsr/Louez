import type { SignInMethods } from "./sign-in-methods";
import type { AuthMode } from "./util.auth-door";

/** The method of this browser's last successful sign-in, as the sign-in page names it. */
export type LastSignInMethod = "password" | "emailOtp" | "google" | "passkey";

export type InitialLoginStep = "password" | "email";

/**
 * Reads Better Auth's last-used method cookie (LAST_LOGIN_METHOD_COOKIE in @louez/auth): its
 * values are the sign-in paths it saw. Anything else reads as nothing remembered.
 */
export const parseLastLoginMethod = (value: string | null | undefined): LastSignInMethod | null => {
  switch (value) {
    case "email-otp":
    case "magic-link":
      return "emailOtp";
    case "email":
      return "password";
    case "google":
      return "google";
    case "passkey":
      return "passkey";
    default:
      return null;
  }
};

/** The remembered method, unless this instance no longer offers it. */
export const lastMethodOffered = (
  methods: SignInMethods,
  last: LastSignInMethod | null,
): LastSignInMethod | null => {
  if (last === "google" && !methods.google) return null;
  if (last === "password" && !methods.password) return null;
  if (last === "emailOtp" && !methods.emailOtp) return null;
  return last;
};

/**
 * Step a door opens on. /signup opens on the instance's way to create an account (a password on
 * a standalone instance, an e-mail code on the platform). /login reopens the form-based method
 * used last; Google and a passkey are offered on both steps, so they leave the default.
 */
export const resolveInitialLoginStep = (
  mode: AuthMode,
  methods: SignInMethods,
  last: LastSignInMethod | null,
): InitialLoginStep => {
  if (mode === "signup") return methods.password === "primary" ? "password" : "email";
  if (!methods.password) return "email";
  if (!methods.emailOtp) return "password";
  if (last === "password") return "password";
  if (last === "emailOtp") return "email";
  return methods.password === "primary" ? "password" : "email";
};

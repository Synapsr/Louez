import { isInNativeApp } from "@/lib/native/bridge";

/**
 * The address a sign-in code was just sent to, so the sign-in page opens on the code again
 * after a reload, or after the phone closed the Louez app while the person read their e-mail
 * (the app then starts over on the sign-in page).
 */
const PENDING_SIGN_IN_CODE_KEY = "louez:pending-sign-in-code";

/** A code is valid for 5 minutes (Better Auth's e-mail OTP); a slow inbox gets a little more. */
export const PENDING_SIGN_IN_CODE_MAX_AGE_MS = 10 * 60 * 1000;

/**
 * Where it is kept: in the app, the WebView's local storage, which outlives the app's process;
 * in a browser, the tab's session storage, which a reload or a discarded tab keeps but no other
 * tab or later visitor of a shared computer sees. Null when the browser refuses storage.
 */
export function pendingSignInCodeStorage(): Storage | null {
  try {
    return isInNativeApp() ? window.localStorage : window.sessionStorage;
  } catch {
    return null;
  }
}

export function rememberPendingSignInCode(
  storage: Storage | null,
  email: string,
  now: number = Date.now(),
): void {
  try {
    storage?.setItem(PENDING_SIGN_IN_CODE_KEY, JSON.stringify({ email, sentAt: now }));
  } catch {
    // Full or blocked storage: the page simply opens on the e-mail step.
  }
}

/** The address a code went to less than PENDING_SIGN_IN_CODE_MAX_AGE_MS ago, or null. */
export function readPendingSignInCode(
  storage: Storage | null,
  now: number = Date.now(),
): string | null {
  try {
    const raw = storage?.getItem(PENDING_SIGN_IN_CODE_KEY);
    if (!raw) return null;
    const value: unknown = JSON.parse(raw);
    if (typeof value !== "object" || value === null) return null;
    const { email, sentAt } = value as Record<string, unknown>;
    if (typeof email !== "string" || !email || typeof sentAt !== "number") return null;
    const age = now - sentAt;
    if (age < 0 || age > PENDING_SIGN_IN_CODE_MAX_AGE_MS) {
      storage?.removeItem(PENDING_SIGN_IN_CODE_KEY);
      return null;
    }
    return email;
  } catch {
    return null;
  }
}

/** Signed in, or back to the e-mail step: the code is no longer awaited. */
export function forgetPendingSignInCode(storage: Storage | null): void {
  try {
    storage?.removeItem(PENDING_SIGN_IN_CODE_KEY);
  } catch {
    // Nothing kept, nothing to forget.
  }
}

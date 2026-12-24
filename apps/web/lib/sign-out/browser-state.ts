import { forgetGleapIdentity } from "@/lib/gleap-identity";
import { posthog } from "@/lib/posthog-client";

import { forgetAccountStorage } from "./account-storage";

/**
 * Once a session has ended, in this browser: the account's keys of the
 * storage, the analytics identity (a new anonymous id) and the support
 * widget's identity where it started. Never throws: a tool that never loaded
 * has nothing to forget.
 */
export function clearAccountBrowserState(): void {
  try {
    forgetAccountStorage(window.localStorage, window.sessionStorage);
  } catch {
    // No storage in this browser.
  }
  try {
    posthog.reset();
  } catch {
    // Analytics failed to forget.
  }
  try {
    forgetGleapIdentity();
  } catch {
    // The support widget failed to forget.
  }
}

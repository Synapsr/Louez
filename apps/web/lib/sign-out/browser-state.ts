import Gleap from "gleap";
import posthog from "posthog-js";

import { forgetAccountStorage } from "./account-storage";

/**
 * Once a session has ended, in this browser: the account's keys of the
 * storage, the analytics identity (a new anonymous id) and the support
 * widget's identity. Never throws: a tool that never loaded has nothing to
 * forget.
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
    // Analytics never started here.
  }
  try {
    Gleap.clearIdentity();
  } catch {
    // The support widget never started here.
  }
}

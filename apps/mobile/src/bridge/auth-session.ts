/**
 * The system browser session of `browser.authSession` (Stripe Connect
 * onboarding): where it may start, and what the page is told once it ended.
 * Pure (no React Native import) for `node --test`.
 */
import { readReturnPath } from "../navigation";
import { parseUrl } from "../url";
import type { NativeRequestResult } from "./protocol";

/** Sites a session may start on besides the dashboard: Stripe's account onboarding. */
const AUTH_SESSION_HOSTS: ReadonlySet<string> = new Set(["connect.stripe.com"]);

/** True for a page of the dashboard, or of Stripe's account onboarding. */
export function mayStartAuthSession(url: string, origin: string): boolean {
  const parsed = parseUrl(url);
  if (!parsed) return false;
  if (parsed.origin === origin) return true;
  return parsed.scheme === "https" && AUTH_SESSION_HOSTS.has(parsed.hostname);
}

/** How the browser closed, as expo-web-browser says it. */
export interface BrowserSessionEnd {
  type: string;
  url?: string;
}

export type AuthSessionAnswer =
  | { ok: true; result: NativeRequestResult<"browser.authSession"> }
  | { ok: false; message: string };

/**
 * The answer to the page. A success came back through the return route to a
 * page the web may return to (`NATIVE_RETURN_ROOTS`); one that came back
 * anywhere else is refused, never told as a success with no page.
 */
export function readAuthSessionEnd(end: BrowserSessionEnd, origin: string): AuthSessionAnswer {
  if (end.type !== "success") {
    return {
      ok: true,
      result: { type: end.type === "cancel" ? "cancel" : "dismiss", returnPath: null },
    };
  }
  const returnPath = readReturnPath(end.url, origin);
  if (!returnPath) return { ok: false, message: "The session came back to no page of the app" };
  return { ok: true, result: { type: "success", returnPath } };
}

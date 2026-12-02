import { sanitizeCallbackUrl } from "@/lib/utils/util.url";

import { oauthAuthorizeUrl } from "./util.oauth-authorize-url";

/**
 * Where every sign-in method goes once it succeeds, read from the sign-in
 * page's query: the OAuth authorization it was opened for, else the
 * sanitized `callbackUrl` (a path of this app, or an address on its domain).
 */
export const signInCallbackUrl = (searchParams: URLSearchParams, appUrl?: string): string =>
  oauthAuthorizeUrl(searchParams) ?? sanitizeCallbackUrl(searchParams.get("callbackUrl"), appUrl);

// A signing link's page (app/sign) is the customer's, whoever's device opens it:
// a tablet the store is signed in on included. The proxy hands it no cookie and
// no credential, so it never sees a member's session, and keeps it out of
// analytics, caches and search: its URL holds the link's secret.

/** The signing link pages and routes. */
export const isSigningPath = (pathname: string): boolean =>
  pathname === "/sign" || pathname.startsWith("/sign/");

/**
 * Set by the proxy on a signing link request from its `lang` parameter, never
 * by a visitor: the page's language, whatever the device's.
 */
export const SIGNING_LOCALE_HEADER = "x-louez-signing-locale";

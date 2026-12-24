import {
  AUTH_LOCALE_HEADER,
  isLocale,
  defaultLocale,
  preferredLocaleFromAcceptLanguage,
} from "@/i18n/config";
import { HANDOFF_ROUTE_HEADER, isHandoffPath } from "@/lib/handoffs/handoff-privacy";
import { SIGNING_LOCALE_HEADER, isSigningPath } from "@/lib/signing/signing-privacy";
import { DEMO_LOCALE_HEADER, DEMO_ROUTE_HEADER, isDemoPath } from "@/lib/landing-demos/policy";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import { LOUEZ_TERMS_PATH, isBillingOnlyPath } from "@/lib/billing/billing-routes";
import { isBillingEnabled } from "@/lib/billing/mode";
import { DEMO_VERTICAL_KEYS } from "@/lib/demo/verticals/types";
import { isStandaloneMode } from "@/lib/deployment";
import { isDashboardPrivacyPath, louezPrivacyPolicyUrl } from "@/lib/legal/privacy-policy";
import { NO_INDEX_DIRECTIVE, isSearchIndexingEnabled } from "@/lib/search-indexing";
import { EMBED_MODE_HEADER } from "@/lib/embed/util.embed-request";
import { activeStoreSwitchPath } from "@/lib/util.active-store-link";
import { getSubdomain, isLoopbackHost } from "@/lib/util.host";
import { MARKETPLACE_SALES_CHANNEL, SALES_CHANNEL_COOKIE } from "@/lib/util.sales-channel";
import {
  PARTNER_COOKIE,
  PARTNER_COOKIE_MAX_AGE,
  PARTNER_LINK_PARAM,
  encodePartnerCookie,
} from "@/lib/partners/partner-cookie";
import { isPartnerSpacePath, parsePartnerCode } from "@louez/api/contracts/partner-code";
import {
  buildDemoSecurityHeaders,
  buildEmbedSecurityHeaders,
  buildHandoffSecurityHeaders,
  buildSecurityHeaders,
} from "@/lib/util.security-headers";
import { isValidReferralCode } from "@louez/utils/referral-code";
import {
  serializeSiteRef,
  SITE_REF_COOKIE,
  SITE_REF_COOKIE_MAX_AGE,
  siteRefFromSearchParams,
} from "@/lib/acquisition/site-ref";
import {
  isKnownSignupOrigin,
  SIGNUP_ORIGIN_COOKIE,
  SIGNUP_ORIGIN_COOKIE_MAX_AGE,
} from "@/lib/utils/signup-origin";
import { LOGIN_CALLBACK_PATH_HEADER } from "@/lib/utils/util.url";
import { readPublicEnvRuntime, type PublicEnv } from "@/lib/validators/validator.public-env";
import { applyNativeAppCachePolicy } from "@/lib/native/cache-policy";
import { markNativeAppSession } from "@/lib/native/marker-cookie";

// =============================================================================
// CONFIGURATION
// =============================================================================
// All configuration is done via environment variables for maximum flexibility.
// No domains are hardcoded - this works with any domain setup.
//
// Required:
//   NEXT_PUBLIC_APP_DOMAIN - Your base domain (e.g., "louez.io" or "localhost:3000")
//
// Optional:
//   NEXT_PUBLIC_DASHBOARD_SUBDOMAIN - Subdomain for dashboard (default: "app")
//   PREVIEW_STORE_SLUG - For local dev, show this store's storefront instead of dashboard
// =============================================================================

// A published Docker image must pick these up from the container, not the
// builder. Keep the lookup dynamic: Next inlines static NEXT_PUBLIC_* reads at
// build time, and importing the full app env here would validate those frozen
// values as soon as the proxy bundle loads.
const readRuntimeEnv = (name: string): string | undefined => process.env[name];
let runtimePublicEnv: PublicEnv | null = null;

const getRuntimePublicEnv = (): PublicEnv => {
  runtimePublicEnv ??= readPublicEnvRuntime({ readEnv: readRuntimeEnv });
  return runtimePublicEnv;
};

/** Match the widget in the route namespace selected by the proxy. */
function isEmbedPath(pathname: string, storefrontRewrite = false): boolean {
  // A storefront host adds its slug during rewriting: only /embed is its widget.
  if (storefrontRewrite) return /^\/embed(?:\/|$)/.test(pathname);

  // Direct URLs include the slug. Fixed app routes take precedence over [slug].
  if (isDashboardRoute(pathname)) return false;
  const root = pathname.split("/")[1];
  if (
    [
      "api",
      "ingest",
      "_next",
      "dev",
      "demos",
      "files",
      "handoffs",
      "partner",
      "sign",
      "account",
      "account-deleted",
      "privacy",
      "terms",
    ].includes(root ?? "")
  )
    return false;
  return /^\/[^/]+\/embed(?:\/|$)/.test(pathname);
}

/**
 * The handoff page itself, `/handoffs/<token>`: the one document whose form leaves for a
 * provider. With or without a trailing slash, as Next serves the page under both (no
 * redirect between them, `skipTrailingSlashRedirect`). Not `done`, `return` or `refresh`
 * pages, which sit one level deeper. The `resume` route matches too: it answers with a
 * redirect, never a document.
 */
function isHandoffPagePath(pathname: string): boolean {
  return /^\/handoffs\/[^/]+\/?$/.test(pathname);
}

function withRuntimeSecurityHeaders(
  response: NextResponse,
  pathname: string,
  publicEnv: PublicEnv,
  storefrontRewrite = false,
) {
  const options = {
    appDomain: publicEnv.NEXT_PUBLIC_APP_DOMAIN,
    appUrl: publicEnv.NEXT_PUBLIC_APP_URL,
    demoParentOrigins: publicEnv.NEXT_PUBLIC_LOUEZ_DEMO_PARENT_ORIGINS,
    fromHelloApiUrl: publicEnv.NEXT_PUBLIC_FROMHELLO_API_URL,
    isDevelopment: process.env.NODE_ENV === "development",
    // The same condition that renders the tag (components/klibon-tag.tsx).
    klibonEnabled: isBillingEnabled() && Boolean(readRuntimeEnv("KLIBON_PROGRAM_ID")),
    umamiScriptUrl: publicEnv.NEXT_PUBLIC_UMAMI_SCRIPT_URL,
  };
  const securityHeaders = isDemoPath(pathname)
    ? buildDemoSecurityHeaders(options)
    : isEmbedPath(pathname, storefrontRewrite)
      ? buildEmbedSecurityHeaders(options)
      : isHandoffPagePath(pathname)
        ? buildHandoffSecurityHeaders(options)
        : buildSecurityHeaders(options);

  for (const { key, value } of securityHeaders) {
    response.headers.set(key, value);
  }

  return response;
}

// Routes that should never be rewritten to storefront (dashboard/auth routes)
const DASHBOARD_ROUTES = [
  "/login",
  "/signup",
  "/register", // a redirect to /signup
  "/change-password", // a temporary password's mandatory change
  "/oauth", // the OAuth consent page of agent connections
  "/active-store", // the confirmation of a dashboard link naming another store
  "/dashboard",
  "/onboarding",
  "/online-store",
  "/invitation",
  "/multi-store",
  "/admin", // platform-admin area (gated in its layout)
  "/demo", // the browser demo, never a storefront slug
  "/account/delete", // how to delete a Louez account, and its e-mail's confirmation
  "/account-deleted",
];

/** A route owns its path and descendants, never another segment sharing its prefix. */
function hasRouteSegmentPrefix(pathname: string, route: string): boolean {
  return pathname === route || (route !== "/" && pathname.startsWith(`${route}/`));
}

/** Check if the pathname is a dashboard/auth route that should not be rewritten. */
function isDashboardRoute(pathname: string): boolean {
  return DASHBOARD_ROUTES.some((route) => hasRouteSegmentPrefix(pathname, route));
}

/**
 * Check if the request is for static assets or Next.js internals.
 */
function isStaticAsset(pathname: string): boolean {
  return pathname.startsWith("/_next") || pathname.startsWith("/favicon") || pathname.includes(".");
}

/** API routes, the PostHog ingest proxy and static assets: no page, passed through untouched. */
function isPassThroughPath(pathname: string): boolean {
  return (
    hasRouteSegmentPrefix(pathname, "/api") ||
    hasRouteSegmentPrefix(pathname, "/ingest") ||
    isStaticAsset(pathname)
  );
}

function createInternalRewriteUrl(request: NextRequest, pathname: string) {
  const url = request.nextUrl.clone();
  url.pathname = pathname;

  if (isLoopbackHost(url.hostname)) {
    url.protocol = "http:";
  }

  return url;
}

/**
 * A dashboard link that names its store (`?store=<id>`): handed to the
 * active-store route, which switches the store when the user may open it and
 * redirects to the same URL without the parameter. Null for any other request.
 */
function createActiveStoreSwitch(request: NextRequest): NextResponse | null {
  // Page loads only: a Server Action posts to the page's URL and must reach it.
  if (request.method !== "GET") return null;
  const target = activeStoreSwitchPath(request.nextUrl);
  if (!target) return null;
  const url = createInternalRewriteUrl(request, "/");
  const [pathname, search] = target.split("?");
  url.pathname = pathname;
  url.search = search ? `?${search}` : "";
  return NextResponse.rewrite(url, { request: { headers: routingHeaders(request) } });
}

// A streamed redirect from a legacy trade link keeps the initial document and its lang.
const BROWSER_DEMO_PATHS = new Set(["/demo", ...DEMO_VERTICAL_KEYS.map((key) => `/demo/${key}`)]);

/** Derive internal layout markers from routing, never from caller-supplied headers. */
function routingHeaders(request: NextRequest, storefrontRewrite = false): Headers {
  const headers = new Headers(request.headers);
  headers.delete("x-store-slug");
  headers.delete("x-sales-channel");
  headers.delete("x-storefront-path");
  headers.delete(EMBED_MODE_HEADER);
  const { pathname, searchParams } = request.nextUrl;
  if (!storefrontRewrite && (pathname === "/login" || pathname === "/signup")) {
    const locale = searchParams.get("locale");
    headers.set(AUTH_LOCALE_HEADER, isLocale(locale) ? locale : "browser");
  }
  if (!storefrontRewrite && BROWSER_DEMO_PATHS.has(pathname)) {
    headers.set(DEMO_ROUTE_HEADER, "browser");
    const locale = searchParams.get("locale");
    if (isLocale(locale)) headers.set(DEMO_LOCALE_HEADER, locale);
  }
  if (isEmbedPath(pathname, storefrontRewrite)) {
    headers.set(EMBED_MODE_HEADER, "1");
  }
  return headers;
}

function createDashboardResponse(request: NextRequest) {
  const requestHeaders = routingHeaders(request);
  requestHeaders.set(
    LOGIN_CALLBACK_PATH_HEADER,
    `${request.nextUrl.pathname}${request.nextUrl.search}`,
  );

  return NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });
}

/** Rewrite a storefront path onto its internal `/{slug}/...` route. */
function createStorefrontRewrite(request: NextRequest, slug: string) {
  const { pathname } = request.nextUrl;
  const url = createInternalRewriteUrl(request, `/${slug}${pathname}`);
  const requestedChannel = request.nextUrl.searchParams.get("channel");
  const hasMarketplaceCookie =
    request.cookies.get(SALES_CHANNEL_COOKIE)?.value === MARKETPLACE_SALES_CHANNEL;
  const isMarketplaceChannel =
    requestedChannel === MARKETPLACE_SALES_CHANNEL ||
    (requestedChannel !== "direct" && hasMarketplaceCookie);
  const requestHeaders = routingHeaders(request, true);

  // The i18n request config reads the store's fallback language from this
  // before any page runs; it has no route params of its own.
  requestHeaders.set("x-store-slug", slug);
  // The store layout redirects products and categories still addressed by
  // id from this, before its Suspense boundary streams the shell.
  requestHeaders.set("x-storefront-path", `${pathname}${request.nextUrl.search}`);

  if (isMarketplaceChannel) {
    requestHeaders.set("x-sales-channel", MARKETPLACE_SALES_CHANNEL);
  }

  const response = NextResponse.rewrite(url, {
    request: {
      headers: requestHeaders,
    },
  });

  if (requestedChannel === MARKETPLACE_SALES_CHANNEL) {
    response.cookies.set(SALES_CHANNEL_COOKIE, MARKETPLACE_SALES_CHANNEL, {
      path: "/",
      sameSite: "lax",
      httpOnly: true,
      secure: !isLoopbackHost(request.nextUrl.hostname),
    });
  } else if (requestedChannel === "direct" && hasMarketplaceCookie) {
    response.cookies.delete(SALES_CHANNEL_COOKIE);
  }

  // A partner's link (Liens partenaires): last click wins, for the longest
  // window a store may choose; the checkout checks the store's own window and
  // whether the code names one of its partners. Signed with the server's
  // secret, read at runtime like the rest of this file's configuration.
  const partnerCode = parsePartnerCode(request.nextUrl.searchParams.get(PARTNER_LINK_PARAM));
  const partnerSecret = readRuntimeEnv("AUTH_SECRET");
  if (partnerCode && partnerSecret) {
    const value = encodePartnerCookie(slug, partnerCode, new Date(), partnerSecret);
    response.cookies.set(PARTNER_COOKIE, value, {
      maxAge: PARTNER_COOKIE_MAX_AGE,
      path: "/",
      sameSite: "lax",
      httpOnly: true,
      secure: !isLoopbackHost((request.headers.get("host") ?? "").split(":")[0]),
    });
  }

  return response;
}

// =============================================================================
// STANDALONE STORE RESOLUTION
// =============================================================================

// The middleware cannot query the database, so standalone mode resolves the
// instance's storefront slug through an internal API route over loopback.
// A found slug is cached (the TTL also bounds how long a renamed slug serves
// 404s). A "no store yet" result is NOT cached, so the root flips to the
// storefront on the first request after onboarding; a transient failure gets
// a short negative TTL so a burst can't hammer the loopback route. Concurrent
// resolutions share one in-flight promise to avoid a thundering herd.
const STANDALONE_SLUG_TTL_MS = 15_000;
const STANDALONE_SLUG_NEGATIVE_TTL_MS = 2_000;
let standaloneSlugCache: { slug: string; expiresAt: number } | null = null;
let standaloneSlugMiss = 0;
let standaloneSlugInFlight: Promise<string | null> | null = null;

async function getStandaloneStoreSlug(): Promise<string | null> {
  const now = Date.now();
  if (standaloneSlugCache && now < standaloneSlugCache.expiresAt) {
    return standaloneSlugCache.slug;
  }
  if (now < standaloneSlugMiss) {
    // A recent transient failure — hold off instead of re-hammering loopback.
    return null;
  }
  if (standaloneSlugInFlight) {
    return standaloneSlugInFlight;
  }

  standaloneSlugInFlight = (async () => {
    try {
      const port = process.env.PORT ?? "3000";
      const response = await fetch(`http://127.0.0.1:${port}/api/standalone/store`, {
        cache: "no-store",
      });
      if (!response.ok) {
        // 404 = no onboarded store yet: do not cache, so onboarding flips the
        // root immediately. Other codes are transient: back off briefly.
        if (response.status !== 404) {
          standaloneSlugMiss = Date.now() + STANDALONE_SLUG_NEGATIVE_TTL_MS;
        }
        return null;
      }

      const data = (await response.json()) as { slug?: string };
      if (!data.slug) {
        return null;
      }

      standaloneSlugCache = {
        slug: data.slug,
        expiresAt: Date.now() + STANDALONE_SLUG_TTL_MS,
      };
      return data.slug;
    } catch {
      // On any failure the dashboard stays reachable and the storefront
      // recovers on a later request — never take the instance down from here.
      standaloneSlugMiss = Date.now() + STANDALONE_SLUG_NEGATIVE_TTL_MS;
      return null;
    } finally {
      standaloneSlugInFlight = null;
    }
  })();

  return standaloneSlugInFlight;
}

// =============================================================================
// ACQUISITION ATTRIBUTION
// =============================================================================

const REFERRAL_COOKIE = "louez_referral";
const REFERRAL_COOKIE_MAX_AGE = 60 * 60 * 24 * 30; // 30-day attribution window

/**
 * Cross-subdomain cookie domain so a referral captured on the marketing site (the apex,
 * e.g. louez.io) or any *.louez.io surface survives the hop to the dashboard
 * (app.louez.io). Omitted on localhost — browsers reject domain=localhost.
 */
function referralCookieDomain(host: string, appDomain: string): string | undefined {
  const hostname = host.split(":")[0].toLowerCase();
  const baseDomain = appDomain.split(":")[0].toLowerCase();
  if (isLoopbackHost(hostname) || isLoopbackHost(baseDomain)) return undefined;
  if (hostname === baseDomain || hostname.endsWith(`.${baseDomain}`)) {
    return `.${baseDomain}`;
  }
  return undefined;
}

/**
 * Capture a `?ref=` referral code server-side (last-click) onto the shared louez_referral
 * cookie, so attribution survives any entry URL and the OAuth round-trip. No-op when there
 * is no valid code, or when the instance does not bill its stores: referral rewards are
 * billing credits. Edge-safe (pure regex validation). The cookie is consumed and deleted
 * at onboarding, where the self-referral guard and DB lookup live.
 */
function captureReferral(
  request: NextRequest,
  response: NextResponse,
  host: string,
  appDomain: string,
): NextResponse {
  if (!isBillingEnabled()) return response;
  const ref = request.nextUrl.searchParams.get("ref");
  if (ref && isValidReferralCode(ref)) {
    response.cookies.set(REFERRAL_COOKIE, ref, {
      maxAge: REFERRAL_COOKIE_MAX_AGE,
      path: "/",
      sameSite: "lax",
      httpOnly: true,
      secure: !isLoopbackHost(host.split(":")[0]),
      domain: referralCookieDomain(host, appDomain),
    });
  }
  return response;
}

/**
 * Capture a `?from=` sign-up origin (e.g. `?from=reeent`) the same way `?ref=` is captured:
 * last-click, cross-subdomain, so it survives the entry URL and the OAuth round-trip and can
 * still be read once the user lands in onboarding. Only allow-listed values are stored — the
 * cookie decides which education step and which offer copy a new loueur is shown.
 */
function captureSignupOrigin(
  request: NextRequest,
  response: NextResponse,
  host: string,
  appDomain: string,
): NextResponse {
  const from = request.nextUrl.searchParams.get("from");
  if (isKnownSignupOrigin(from)) {
    response.cookies.set(SIGNUP_ORIGIN_COOKIE, from, {
      maxAge: SIGNUP_ORIGIN_COOKIE_MAX_AGE,
      path: "/",
      sameSite: "lax",
      httpOnly: true,
      secure: !isLoopbackHost(host.split(":")[0]),
      domain: referralCookieDomain(host, appDomain),
    });
  }
  return response;
}

/**
 * Keep the louez.io page and button of a link from the site (`?ref_page=`, `?ref_cta=`,
 * with the utm it carries) the same way, last click wins, so the account's creation
 * and the demo's events still read them after the sign-up's steps and the Google
 * round trip (lib/acquisition/site-ref.ts). Checked values only.
 */
function captureSiteRef(
  request: NextRequest,
  response: NextResponse,
  host: string,
  appDomain: string,
): NextResponse {
  const ref = siteRefFromSearchParams(request.nextUrl.searchParams);
  if (ref) {
    response.cookies.set(SITE_REF_COOKIE, serializeSiteRef(ref), {
      maxAge: SITE_REF_COOKIE_MAX_AGE,
      path: "/",
      sameSite: "lax",
      httpOnly: true,
      secure: !isLoopbackHost(host.split(":")[0]),
      domain: referralCookieDomain(host, appDomain),
    });
  }
  return response;
}

/** The last-click acquisition captures, applied to the same outgoing response. */
function captureAcquisition(
  request: NextRequest,
  response: NextResponse,
  host: string,
  appDomain: string,
): NextResponse {
  return captureSiteRef(
    request,
    captureSignupOrigin(
      request,
      captureReferral(request, response, host, appDomain),
      host,
      appDomain,
    ),
    host,
    appDomain,
  );
}

/** The answer for a page this instance does not have: before any layout, for anyone. */
function notFoundResponse(pathname: string, publicEnv: PublicEnv): NextResponse {
  return withRuntimeSecurityHeaders(
    new NextResponse("Not Found", { status: 404, headers: { "content-type": "text/plain" } }),
    pathname,
    publicEnv,
  );
}

/**
 * Louez Cloud's own terms page on an instance that does not bill its stores. Asked only
 * where `/terms` reaches that page, never where it is a store's terms and conditions.
 * Answered here because the page's notFound() comes after the legal layout's loading
 * state has streamed a 200.
 */
function isAbsentLouezTerms(pathname: string): boolean {
  return pathname === LOUEZ_TERMS_PATH && !isBillingEnabled();
}

/**
 * Louez Cloud's privacy policy is louez.io's, in the visitor's language: the dashboard's
 * language cookie, then the browser's, then the site's English. Asked only on a platform,
 * where `/privacy` reaches the dashboard's page, never on a storefront; a standalone
 * instance keeps its own page. Temporary (307): the target depends on the visitor, and
 * no browser keeps it, so the page can come back or the site's paths change. Nothing
 * stores it either: a CDN would hand one visitor's language to the next.
 */
function louezPrivacyRedirect(
  request: NextRequest,
  pathname: string,
  publicEnv: PublicEnv,
): NextResponse | null {
  if (!isDashboardPrivacyPath(pathname)) return null;
  const cookieLocale = request.cookies.get("NEXT_LOCALE")?.value;
  const locale = isLocale(cookieLocale)
    ? cookieLocale
    : preferredLocaleFromAcceptLanguage(request.headers.get("accept-language"));
  const response = NextResponse.redirect(louezPrivacyPolicyUrl(locale), 307);
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Vary", "Accept-Language");
  return withRuntimeSecurityHeaders(response, pathname, publicEnv);
}

/**
 * A page the Louez app may show (the dashboard host's, the handoffs): its WebView is
 * remembered in a cookie (lib/native/marker-cookie.ts), which keeps off APIs, files,
 * storefronts and publicly cached answers.
 */
function withNativeAppMarker(request: NextRequest, response: NextResponse): NextResponse {
  markNativeAppSession(request, response);
  return response;
}

export async function proxy(request: NextRequest): Promise<NextResponse> {
  const response = await routeRequest(request);
  // A page is rendered for a browser or for the Louez app: no cache mixes them.
  if (!isPassThroughPath(request.nextUrl.pathname)) applyNativeAppCachePolicy(request, response);
  // A staging instance (LOUEZ_SEARCH_INDEXING=off): every answer stays out of search.
  if (!isSearchIndexingEnabled()) response.headers.set("X-Robots-Tag", NO_INDEX_DIRECTIVE);
  return response;
}

async function routeRequest(request: NextRequest): Promise<NextResponse> {
  const host = request.headers.get("host") || "";
  const { pathname } = request.nextUrl;
  // These internal markers only come from this proxy, never from a visitor.
  if (
    request.headers.has(AUTH_LOCALE_HEADER) ||
    request.headers.has(DEMO_ROUTE_HEADER) ||
    request.headers.has(DEMO_LOCALE_HEADER) ||
    request.headers.has(HANDOFF_ROUTE_HEADER) ||
    request.headers.has(SIGNING_LOCALE_HEADER)
  )
    return new NextResponse(null, { status: 400 });
  if (isDemoPath(pathname)) {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new NextResponse(null, { status: 405, headers: { Allow: "GET, HEAD" } });
    }
    const requestHeaders = routingHeaders(request);
    requestHeaders.set(DEMO_ROUTE_HEADER, "1");
    const locale = request.nextUrl.searchParams.get("locale");
    requestHeaders.set(DEMO_LOCALE_HEADER, isLocale(locale) ? locale : defaultLocale);
    const response = NextResponse.next({ request: { headers: requestHeaders } });
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
    return withRuntimeSecurityHeaders(response, pathname, getRuntimePublicEnv());
  }

  // A handoff's URL may hold a secret, and so does a partner's space
  // (Liens partenaires): the root layout loads no analytics for them, no page or
  // redirect of them tells another site where the user came from, and in
  // standalone mode they stay off the storefront.
  if (isHandoffPath(pathname) || isPartnerSpacePath(pathname)) {
    const requestHeaders = routingHeaders(request);
    requestHeaders.set(HANDOFF_ROUTE_HEADER, "1");
    const response = withRuntimeSecurityHeaders(
      NextResponse.next({ request: { headers: requestHeaders } }),
      pathname,
      getRuntimePublicEnv(),
    );
    response.headers.set("Referrer-Policy", "no-referrer");
    response.headers.set("Cache-Control", "no-store");
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
    return withNativeAppMarker(request, response);
  }

  // A signing link's page, on whatever host it is opened: the customer's, even on
  // a device signed in to the store. It gets no cookie and no credential, so no
  // member's session; no analytics, no referrer, no cache and no indexing, as its
  // URL holds the link's secret; and it sets no cookie.
  if (isSigningPath(pathname)) {
    const requestHeaders = routingHeaders(request);
    for (const name of ["cookie", "authorization"]) requestHeaders.delete(name);
    requestHeaders.set(HANDOFF_ROUTE_HEADER, "1");
    const lang = request.nextUrl.searchParams.get("lang");
    if (isLocale(lang)) requestHeaders.set(SIGNING_LOCALE_HEADER, lang);
    const response = withRuntimeSecurityHeaders(
      NextResponse.next({ request: { headers: requestHeaders } }),
      pathname,
      getRuntimePublicEnv(),
    );
    response.headers.set("Referrer-Policy", "no-referrer");
    response.headers.set("Cache-Control", "no-store");
    response.headers.set("X-Robots-Tag", "noindex, nofollow");
    return response;
  }

  // -----------------------------------------------------------------------------
  // 1. PASS THROUGH: API routes, PostHog ingest proxy, and static assets
  // -----------------------------------------------------------------------------
  // /ingest must reach the next.config.ts rewrites untouched: rewriting it to
  // /{slug}/ingest on storefront subdomains 404s every PostHog capture call.
  if (isPassThroughPath(pathname)) {
    const headers = routingHeaders(request);
    // The analytics proxy hands the request to PostHog: neither the session's
    // cookies nor the page it came from (a renter's search) go with it.
    if (hasRouteSegmentPrefix(pathname, "/ingest")) {
      for (const name of ["cookie", "authorization", "referer"]) headers.delete(name);
    }
    return NextResponse.next({ request: { headers } });
  }

  const publicEnv = getRuntimePublicEnv();

  // Billing pages do not exist on an instance that does not bill its stores
  // (LOUEZ_BILLING off). Answered here, before any layout redirects to the login.
  if (!isBillingEnabled() && isBillingOnlyPath(pathname)) {
    return notFoundResponse(pathname, publicEnv);
  }

  const appDomain = publicEnv.NEXT_PUBLIC_APP_DOMAIN;
  const dashboardSubdomain = publicEnv.NEXT_PUBLIC_DASHBOARD_SUBDOMAIN;
  const previewStoreSlug = readRuntimeEnv("PREVIEW_STORE_SLUG") || "";
  const subdomain = getSubdomain(host, appDomain);

  // -----------------------------------------------------------------------------
  // 2. STANDALONE: single store on a single origin (the default mode)
  // -----------------------------------------------------------------------------
  // The instance's storefront is served at the root of whatever host it runs
  // on; dashboard/auth routes stay reachable by path. Platform deployments
  // (LOUEZ_MODE=platform) skip this branch entirely, and referral capture is
  // deliberately absent here — the referral program is platform machinery.
  if (isStandaloneMode()) {
    if (isDashboardRoute(pathname)) {
      return withNativeAppMarker(
        request,
        withRuntimeSecurityHeaders(
          createActiveStoreSwitch(request) ??
            NextResponse.next({ request: { headers: routingHeaders(request) } }),
          pathname,
          publicEnv,
        ),
      );
    }

    const slug = await getStandaloneStoreSlug();
    if (!slug) {
      // Fresh install: no onboarded store yet. Fall through to the dashboard
      // root, which walks the visitor to /login and /onboarding.
      if (isAbsentLouezTerms(pathname)) return notFoundResponse(pathname, publicEnv);
      return withNativeAppMarker(
        request,
        withRuntimeSecurityHeaders(
          NextResponse.next({ request: { headers: routingHeaders(request) } }),
          pathname,
          publicEnv,
        ),
      );
    }

    return withRuntimeSecurityHeaders(
      createStorefrontRewrite(request, slug),
      pathname,
      publicEnv,
      true,
    );
  }

  // -----------------------------------------------------------------------------
  // 3. LOCAL DEVELOPMENT: Preview a storefront without subdomains
  // -----------------------------------------------------------------------------
  // When running locally with PREVIEW_STORE_SLUG set, rewrite to that store's
  // storefront (except for dashboard routes which should remain accessible).
  const isLocalhost = host.includes("localhost") || host.includes("127.0.0.1");

  if (isLocalhost && !subdomain && previewStoreSlug && !isDashboardRoute(pathname)) {
    return withRuntimeSecurityHeaders(
      captureAcquisition(
        request,
        createStorefrontRewrite(request, previewStoreSlug),
        host,
        appDomain,
      ),
      pathname,
      publicEnv,
      true,
    );
  }

  // -----------------------------------------------------------------------------
  // 4. DASHBOARD: Configured subdomain or localhost without preview mode
  // -----------------------------------------------------------------------------
  // Dashboard is served from:
  //   - {DASHBOARD_SUBDOMAIN}.{APP_DOMAIN} (e.g., app.example.com)
  //   - localhost (when PREVIEW_STORE_SLUG is not set)
  if (subdomain === dashboardSubdomain || (isLocalhost && !subdomain)) {
    if (isAbsentLouezTerms(pathname)) return notFoundResponse(pathname, publicEnv);
    const privacyRedirect = louezPrivacyRedirect(request, pathname, publicEnv);
    if (privacyRedirect) return privacyRedirect;
    const storeSwitch = createActiveStoreSwitch(request);
    if (storeSwitch) {
      return withNativeAppMarker(
        request,
        withRuntimeSecurityHeaders(storeSwitch, pathname, publicEnv),
      );
    }
    return withNativeAppMarker(
      request,
      withRuntimeSecurityHeaders(
        captureAcquisition(request, createDashboardResponse(request), host, appDomain),
        pathname,
        publicEnv,
      ),
    );
  }

  // -----------------------------------------------------------------------------
  // 5. STOREFRONT: Any other subdomain becomes a store slug
  // -----------------------------------------------------------------------------
  // {slug}.{APP_DOMAIN} → rewrite to /{slug}/* routes
  // Excludes "www" which should show the landing page
  if (subdomain && subdomain !== "www") {
    return withRuntimeSecurityHeaders(
      captureAcquisition(request, createStorefrontRewrite(request, subdomain), host, appDomain),
      pathname,
      publicEnv,
      true,
    );
  }

  // -----------------------------------------------------------------------------
  // 6. DEFAULT: Pass through (landing page, www, etc.)
  // -----------------------------------------------------------------------------
  if (isAbsentLouezTerms(pathname)) return notFoundResponse(pathname, publicEnv);
  const privacyRedirect = louezPrivacyRedirect(request, pathname, publicEnv);
  if (privacyRedirect) return privacyRedirect;
  return withRuntimeSecurityHeaders(
    captureAcquisition(
      request,
      NextResponse.next({ request: { headers: routingHeaders(request) } }),
      host,
      appDomain,
    ),
    pathname,
    publicEnv,
  );
}

export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - api (API routes - handled separately)
     * - _next/static (static files)
     * - _next/image (image optimization)
     * - favicon.ico (favicon)
     */
    "/((?!api(?:/|$)|_next/static(?:/|$)|_next/image(?:/|$)|favicon\\.ico$).*)",
  ],
};

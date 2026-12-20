/**
 * Where a URL a WebView wants to open goes. Every navigation of every WebView
 * (link, redirect, `window.open`, `target="_blank"`) and every notification
 * tap goes through here. Pure (no React Native import) so it runs under
 * `node --test`.
 */
import {
  LOUEZ_NATIVE_RETURN_URL_PREFIX,
  NATIVE_PURCHASE_HOSTS,
  NATIVE_SYSTEM_HOSTS,
  NATIVE_TAB_ROOTS,
  type NativeTabId,
  isNativeAppPagePath,
  isNativeDownloadPath,
  isNativeFullScreenPath,
  isNativeLinkPath,
  isNativeResourcePath,
  isNativeReturnPath,
  isNativeSignedOutPath,
  ownerTabForPath,
} from "./bridge/protocol";
import { normalizePath, parseUrl, pathOf, queryParam } from "./url";

/** The kind of screen a WebView lives in. */
export type ScreenKind =
  /** One of the four tabs. */
  | "tab"
  /** The single full-screen WebView shown while signed out (`/login`…). */
  | "signed-out"
  /** A full-screen page over the tabs, with a native close button. */
  | "full-screen";

export interface NavigationContext {
  /** Trusted dashboard origin, e.g. `https://app.louez.io`. */
  origin: string;
  screen: ScreenKind;
  /** The tab this WebView is (null outside the tabs). */
  tab: NativeTabId | null;
  isTopFrame: boolean;
}

export type NavigationDecision =
  /** Load it in this WebView. */
  | { action: "load" }
  /** Never loaded, nothing else happens. */
  | { action: "block" }
  /** A dashboard page owned by another tab: show that tab and open it there. */
  | { action: "switch-tab"; tab: NativeTabId; path: string }
  /** A signed-in dashboard page reached from a full-screen page: close it and open the page in a tab. */
  | { action: "open-in-tab"; tab: NativeTabId | null; path: string }
  /** A signed-out page reached from the tabs: the session ended. */
  | { action: "signed-out"; path: string }
  /** A full-screen page (onboarding, store editor…): open it over the tabs. */
  | { action: "full-screen"; path: string }
  /** A download path: never loaded, the page is asked to fetch it (`file.download`). */
  | { action: "download"; url: string }
  /** A purchase surface: blocked, the user is told it is not available in the app. */
  | { action: "purchase" }
  /** Another site (storefronts, docs, Stripe Express…): the in-app browser. */
  | { action: "in-app-browser"; url: string }
  /** Mail, phone, SMS, WhatsApp, calendar subscription: the system. */
  | { action: "system"; url: string };

/** Link schemes handed to the system apps. Nothing else ever leaves the app. */
export const SYSTEM_SCHEMES: ReadonlySet<string> = new Set([
  "mailto",
  "tel",
  "sms",
  "whatsapp",
  "webcal",
]);

/** https hosts opened by the system rather than the in-app browser. */
const SYSTEM_HOSTS: ReadonlySet<string> = new Set(NATIVE_SYSTEM_HOSTS);

const PURCHASE_HOSTS: ReadonlySet<string> = new Set(NATIVE_PURCHASE_HOSTS);

/** Schemes a frame may use for its own content (never the main frame). */
const FRAME_SCHEMES: ReadonlySet<string> = new Set(["about", "data", "blob", "http", "https"]);

/** `/dashboard` or one of its pages. */
export function isDashboardPath(path: string): boolean {
  const normalized = normalizePath(path);
  return normalized === "/dashboard" || normalized.startsWith("/dashboard/");
}

export function decideNavigation(url: string, context: NavigationContext): NavigationDecision {
  const parsed = parseUrl(url);
  if (!parsed) return { action: "block" };
  const origin = context.origin.toLowerCase();

  if (!context.isTopFrame) {
    // Frames (Stripe Elements, maps, videos) keep their content, except a
    // purchase page and anything that is not web content.
    if (PURCHASE_HOSTS.has(parsed.hostname)) return { action: "block" };
    return FRAME_SCHEMES.has(parsed.scheme) ? { action: "load" } : { action: "block" };
  }

  if (SYSTEM_SCHEMES.has(parsed.scheme)) return { action: "system", url };
  if (parsed.scheme !== "https" && parsed.scheme !== "http") return { action: "block" };

  if (parsed.origin === origin) return decideSameOrigin(url, parsed.path, parsed.rest, context);

  if (parsed.scheme !== "https") return { action: "block" };
  if (PURCHASE_HOSTS.has(parsed.hostname)) return { action: "purchase" };
  if (SYSTEM_HOSTS.has(parsed.hostname)) return { action: "system", url };
  return { action: "in-app-browser", url };
}

function decideSameOrigin(
  url: string,
  rawPath: string,
  rest: string,
  context: NavigationContext,
): NavigationDecision {
  const path = normalizePath(rawPath);
  const page = path + rest;

  if (isNativeDownloadPath(path)) return { action: "download", url };

  if (isNativeSignedOutPath(path)) {
    return context.screen === "signed-out"
      ? { action: "load" }
      : { action: "signed-out", path: page };
  }

  if (isNativeFullScreenPath(path)) {
    // Signed out, the only WebView already takes the whole screen (a new
    // account's first setup runs in it).
    return context.screen === "tab" ? { action: "full-screen", path: page } : { action: "load" };
  }

  if (isDashboardPath(path)) {
    const owner = ownerTabForPath(path);
    if (context.screen === "full-screen") return { action: "open-in-tab", tab: owner, path: page };
    // Signed out, the page is loaded where it is: the shell opens the tabs
    // once the dashboard actually shows (a refused session lands on /login).
    if (context.screen === "signed-out") return { action: "load" };
    if (owner && owner !== context.tab) return { action: "switch-tab", tab: owner, path: page };
  }

  // A storefront, the partner space, the admin…: no part of the app, and
  // never in a WebView with the bridge.
  if (!isNativeAppPagePath(path) && !isNativeResourcePath(path)) {
    return { action: "in-app-browser", url };
  }

  // Other dashboard pages (products, settings…), the app's other pages and
  // the origin's APIs (sign-in callbacks) stay in this WebView.
  return { action: "load" };
}

/**
 * What `window.open` / `target="_blank"` opens. Any frame may ask for one
 * (the app cannot tell which on Android), so a new window never changes the
 * shell: another site opens in the in-app browser (https only), mail, phone,
 * messages and WhatsApp go to the system, a purchase page shows its notice,
 * and a page of the app that this WebView would load opens in it. A sign-in
 * page, a download, another tab's page or a full-screen page is refused, and
 * so is a blank popup (scripts writing into it). The caller also requires a
 * recent real touch on the WebView.
 */
export function decideNewWindow(
  url: string,
  context: Omit<NavigationContext, "isTopFrame">,
): NavigationDecision {
  if (!url || /^about:blank/i.test(url.trim())) return { action: "block" };
  const decision = decideNavigation(url, { ...context, isTopFrame: true });
  const parsed = parseUrl(url);
  switch (decision.action) {
    case "in-app-browser":
      return parsed?.scheme === "https" ? decision : { action: "block" };
    case "system":
    case "purchase":
      return decision;
    case "load":
      // A page of the app, never an API address (a sign-out or a return URL).
      return parsed && isNativeAppPagePath(normalizePath(parsed.path))
        ? decision
        : { action: "block" };
    default:
      return { action: "block" };
  }
}

/** What lets a WebView act beyond its own page. */
export interface DecisionGuard {
  /** Its screen is the one on top. */
  visible: boolean;
  /** A real touch on it in the last seconds (or a screen reader drives it). */
  recentTouch: boolean;
}

/**
 * What a decision may still do from where it was taken. A WebView not on
 * screen (a warming tab, a tab behind another one or behind the full-screen
 * page) only loads its own pages or ends the session: anything else would
 * act over what the user is doing. A system app or a browser also needs a
 * recent real touch: no script opens one on its own.
 */
export function guardDecision(
  decision: NavigationDecision,
  guard: DecisionGuard,
): NavigationDecision {
  switch (decision.action) {
    case "load":
    case "block":
    case "signed-out":
      return decision;
    case "system":
    case "in-app-browser":
      return guard.visible && guard.recentTouch ? decision : { action: "block" };
    default:
      return guard.visible ? decision : { action: "block" };
  }
}

/**
 * A page of the app given from outside (a notification, a link, a return
 * URL): a path that `accepts` (or the same page as an absolute URL of the
 * dashboard's origin), never a download, never another site. Returns the
 * page as `path?query#hash`, or null.
 */
function readAppTarget(
  raw: unknown,
  origin: string,
  accepts: (path: string) => boolean,
): string | null {
  if (typeof raw !== "string") return null;
  const value = raw.trim();
  if (!value || value.length > 2048 || /[\s\\]/.test(value)) return null;
  let path: string;
  let rest: string;
  if (value.startsWith("/")) {
    if (value.startsWith("//")) return null;
    const cut = value.search(/[?#]/);
    path = cut === -1 ? value : value.slice(0, cut);
    rest = cut === -1 ? "" : value.slice(cut);
  } else {
    const parsed = parseUrl(value);
    if (!parsed || parsed.origin !== origin.toLowerCase()) return null;
    path = parsed.path;
    rest = parsed.rest;
  }
  if (/(^|\/)\.\.?(\/|$)/.test(path) || /%2e|%2f|%5c/i.test(path)) return null;
  const normalized = normalizePath(path);
  if (!accepts(normalized) || isNativeDownloadPath(normalized)) return null;
  return normalized + rest;
}

/** A dashboard page (`/dashboard…`) given by a notification or the shell, or null. */
export function readDashboardTarget(raw: unknown, origin: string): string | null {
  return readAppTarget(raw, origin, isDashboardPath);
}

/**
 * The page a link that opened the app shows (`NATIVE_LINK_PATHS`: the
 * dashboard, the account deletion confirmation), or null.
 */
export function readLinkTarget(raw: unknown, origin: string): string | null {
  return readAppTarget(raw, origin, isNativeLinkPath);
}

/** Where a notification tap opens: its page, in its owner tab (null: the current tab). */
export function resolvePushTarget(
  data: unknown,
  origin: string,
): { tab: NativeTabId | null; path: string } | null {
  if (!data || typeof data !== "object" || !("url" in data)) return null;
  const path = readDashboardTarget(data.url, origin);
  if (!path) return null;
  return { tab: ownerTabForPath(pathOf(path)), path };
}

/**
 * The page a system browser session hands back:
 * `louez://native-return?to=<path>`, a path the web may return to
 * (`NATIVE_RETURN_ROOTS`: the dashboard, the onboarding). Null for anything
 * else.
 */
export function readReturnPath(returnUrl: unknown, origin: string): string | null {
  if (typeof returnUrl !== "string" || !returnUrl.startsWith(LOUEZ_NATIVE_RETURN_URL_PREFIX))
    return null;
  const rest = returnUrl.slice(LOUEZ_NATIVE_RETURN_URL_PREFIX.length);
  if (rest && !rest.startsWith("?") && !rest.startsWith("#") && !rest.startsWith("/?")) return null;
  const query = rest.startsWith("/") ? rest.slice(1) : rest;
  return readAppTarget(queryParam(query, "to"), origin, isNativeReturnPath);
}

/** True when `page` is the tab's own root page (re-tap there sends `tab.reselected`). */
export function isOnTabRoot(page: string | null, tab: NativeTabId): boolean {
  return page === null || pathOf(page) === NATIVE_TAB_ROOTS[tab];
}

/**
 * What a page a WebView reached says about the session, for the pages the
 * app was never asked about (client-side navigations, redirects the system
 * followed on its own): a tab or the full-screen page on the sign-in page
 * means the session ended; the signed-out WebView on a dashboard page means
 * the user is in.
 */
export function sessionChangeFor(
  url: string,
  context: { origin: string; screen: ScreenKind },
): { action: "signed-out" | "signed-in"; path: string } | null {
  const parsed = parseUrl(url);
  if (!parsed || parsed.origin !== context.origin.toLowerCase()) return null;
  const path = normalizePath(parsed.path);
  if (context.screen !== "signed-out" && isNativeSignedOutPath(path)) {
    return { action: "signed-out", path: path + parsed.rest };
  }
  if (context.screen === "signed-out" && isDashboardPath(path)) {
    return { action: "signed-in", path: path + parsed.rest };
  }
  return null;
}

/** The dashboard page of a URL of the dashboard's origin (`/x?y`), or null. */
export function pageOfUrl(url: string, origin: string): string | null {
  const parsed = parseUrl(url);
  if (!parsed || parsed.origin !== origin.toLowerCase()) return null;
  return normalizePath(parsed.path) + parsed.rest;
}

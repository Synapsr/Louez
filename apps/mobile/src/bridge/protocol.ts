/**
 * Contract between the Louez dashboard (app.louez.io) and the Louez native
 * app (apps/mobile, Expo). The app shows the dashboard's own pages in
 * WebViews and adds what only a phone can do: native tabs, back gestures,
 * haptics, push notifications, the share sheet, files and printing.
 *
 * This file is the single source of truth for both sides. It imports
 * nothing, so apps/mobile copies it as-is (`pnpm protocol:sync` there, and a
 * test fails when the copy drifts).
 *
 * Compatibility: phones keep old app versions for months. Never change the
 * shape or meaning of an existing message. Add new ones, bump
 * LOUEZ_NATIVE_PROTOCOL_VERSION, and let the web check the version before
 * using them.
 *
 * Transport:
 *  - web → app: `window.LouezNative.postMessage(JSON.stringify(message))`.
 *    The app injects `window.LouezNative` before the page's own scripts.
 *    A message is either a request (channel "louez", answered) or a shell
 *    signal (channel "louez-shell", never answered).
 *  - app → web: the app calls `window.LouezNative.receive(message)`, which
 *    dispatches a LOUEZ_NATIVE_EVENT CustomEvent on `window` with the message
 *    as `detail`.
 */

export const LOUEZ_NATIVE_PROTOCOL_VERSION = 1;

/** User-Agent suffix the app adds: `LouezApp/<appVersion> (<platform>; protocol <n>)`. */
export const LOUEZ_APP_UA_PRODUCT = "LouezApp";

/**
 * HttpOnly marker cookie the web sets once it saw the app's User-Agent, so a
 * request that lost the suffix (a service worker, a download) is still known
 * to come from the app.
 */
export const LOUEZ_NATIVE_COOKIE = "louez_native_app";

/** `<html data-native-app="ios|android">`, set by the server and again by the injected script. */
export const LOUEZ_NATIVE_HTML_ATTRIBUTE = "data-native-app";

/** DOM event carrying app → web messages. */
export const LOUEZ_NATIVE_EVENT = "louez:native";

/**
 * CSS variables the app sets on `<html>`, in CSS pixels. The top one is the
 * status bar; the bottom one is the home indicator plus the floating tab bar
 * when it is shown. The web pads its sticky header, its scroll end and every
 * bottom-fixed element with them.
 */
export const LOUEZ_NATIVE_TOP_INSET_VAR = "--louez-native-top-inset";
export const LOUEZ_NATIVE_BOTTOM_INSET_VAR = "--louez-native-bottom-inset";

/** Custom URL scheme of the app, used only for returns from system browser sessions. */
export const LOUEZ_APP_SCHEME = "louez";

/**
 * Web route that sends a system browser session (Stripe onboarding) back to
 * the app: `/api/native/return?to=<dashboard path>` redirects to
 * `louez://native-return?to=<dashboard path>`.
 */
export const LOUEZ_NATIVE_RETURN_PATH = "/api/native/return";
export const LOUEZ_NATIVE_RETURN_URL_PREFIX = `${LOUEZ_APP_SCHEME}://native-return`;

/**
 * Pages a system browser session may come back to: the dashboard and the
 * first setup (Stripe started from the onboarding), each with its sub-pages.
 * The web sends anything else back to /dashboard; the app refuses it.
 */
export const NATIVE_RETURN_ROOTS: readonly string[] = ["/dashboard", "/onboarding"];

export function isNativeReturnPath(pathname: string): boolean {
  return NATIVE_RETURN_ROOTS.some((root) => isUnder(pathname, root));
}

/** Largest file the web may hand to the app through `file.*` (bytes). */
export const LOUEZ_NATIVE_MAX_FILE_BYTES = 50 * 1024 * 1024;
/** Size of one `file.chunk.append` piece before base64 (bytes). */
export const LOUEZ_NATIVE_FILE_CHUNK_BYTES = 512 * 1024;
/** Longest HTML document `print` takes in one message (characters); the app refuses a longer one. */
export const LOUEZ_NATIVE_MAX_PRINT_HTML_LENGTH = 900_000;

export type NativePlatform = "ios" | "android";

export interface LouezAppUserAgent {
  platform: NativePlatform;
  appVersion: string;
  protocolVersion: number;
}

/** Builds the User-Agent suffix the app sends (the app's `applicationNameForUserAgent`). */
export function formatLouezAppUserAgent(app: LouezAppUserAgent): string {
  return `${LOUEZ_APP_UA_PRODUCT}/${app.appVersion} (${app.platform}; protocol ${app.protocolVersion})`;
}

/** Reads the app's suffix from a User-Agent. Null for any browser. */
export function parseLouezAppUserAgent(
  userAgent: string | null | undefined,
): LouezAppUserAgent | null {
  if (!userAgent) return null;
  const match = /LouezApp\/([0-9A-Za-z.+-]{1,32}) \((ios|android); protocol (\d{1,4})\)/.exec(
    userAgent,
  );
  if (!match) return null;
  return {
    appVersion: match[1],
    platform: match[2] as NativePlatform,
    protocolVersion: Number(match[3]),
  };
}

// ---------------------------------------------------------------------------
// Tabs and screens
// ---------------------------------------------------------------------------

/**
 * The native tab bar mirrors the dashboard's phone tab bar: Home,
 * Reservations, a Create button (a native sheet, not a tab), Customers and
 * Menu. Each tab is its own WebView with its own history.
 */
export type NativeTabId = "home" | "reservations" | "customers" | "menu";

export const NATIVE_TAB_ROOTS: Record<NativeTabId, string> = {
  home: "/dashboard",
  reservations: "/dashboard/reservations",
  customers: "/dashboard/customers",
  // A dashboard page listing everything the desktop sidebar holds.
  menu: "/dashboard/menu",
};

export const NATIVE_TAB_ORDER: readonly NativeTabId[] = [
  "home",
  "reservations",
  "customers",
  "menu",
];

function isUnder(pathname: string, root: string): boolean {
  return pathname === root || pathname.startsWith(`${root}/`);
}

/**
 * The tab a dashboard page belongs to, or null when it can open in whichever
 * tab is showing (products, settings, analytics… pushed on the current tab).
 * A notification or a link that opens the app shows its page in this tab. A
 * link tapped in another tab shows this tab only for its root page (the
 * list); a deeper page (a customer's reservation) is pushed on the tab it was
 * tapped in (older app builds switched tabs for it too).
 */
export function ownerTabForPath(pathname: string): NativeTabId | null {
  if (pathname === NATIVE_TAB_ROOTS.home) return "home";
  if (isUnder(pathname, NATIVE_TAB_ROOTS.reservations)) return "reservations";
  if (isUnder(pathname, NATIVE_TAB_ROOTS.customers)) return "customers";
  if (isUnder(pathname, NATIVE_TAB_ROOTS.menu)) return "menu";
  return null;
}

/**
 * On a page's link back to the page above it (an arrow in its header). In
 * the app, the page steps back in the tab's history instead when there is a
 * page before, as a native back button does: the link's target is only where
 * a page opened on its own goes back to. The app's own link handling leaves
 * such a link to the page, even to another tab's root.
 */
export const NATIVE_BACK_LINK_ATTRIBUTE = "data-native-back";

/** True for a tab's own root page (where the tab bar's re-tap scrolls to top). */
export function isNativeTabRoot(pathname: string): boolean {
  return NATIVE_TAB_ORDER.some((tab) => NATIVE_TAB_ROOTS[tab] === pathname);
}

/**
 * Pages shown signed out, without the tab bar, in a single WebView. Reaching
 * one of them from a tab means the session ended: the app closes the tabs.
 * `/account-deleted` is the page a deleted account ends on.
 */
export const NATIVE_SIGNED_OUT_PATHS: readonly string[] = [
  "/login",
  "/signup",
  "/change-password",
  "/account-deleted",
];

/**
 * Signed-in pages that take the whole screen, without the tab bar: the first
 * setup, team invitations, the store editor and the other desktop-sized tools.
 * The app shows them in a full-screen WebView with a native close button.
 */
export const NATIVE_FULL_SCREEN_PATHS: readonly string[] = [
  "/onboarding",
  "/invitation",
  "/active-store",
  "/online-store",
  "/multi-store",
  "/oauth",
];

export function isNativeSignedOutPath(pathname: string): boolean {
  return NATIVE_SIGNED_OUT_PATHS.some((root) => isUnder(pathname, root));
}

export function isNativeFullScreenPath(pathname: string): boolean {
  return NATIVE_FULL_SCREEN_PATHS.some((root) => isUnder(pathname, root));
}

/**
 * The pages the app shows in its WebViews: the dashboard, the sign-in pages,
 * the full-screen setup pages, the handoffs and the legal pages (`/` only
 * redirects into them). Any other page of the dashboard host (a storefront
 * under `/<slug>`, the partner space, the platform admin, the demo) is no
 * part of the app: it gets no bridge, and the app opens it in the in-app
 * browser. A root added later reaches only the app versions built after it.
 */
export const NATIVE_APP_PAGE_ROOTS: readonly string[] = [
  "/dashboard",
  ...NATIVE_SIGNED_OUT_PATHS,
  "/register", // a redirect to /signup
  ...NATIVE_FULL_SCREEN_PATHS,
  "/handoffs",
  "/terms",
  "/privacy",
  "/account/delete",
];

/**
 * Pages whose links open the app (Universal Links, App Links), each with its
 * sub-pages: the dashboard, and the e-mail link that confirms an account
 * deletion, opened where the person is signed in. The web publishes them in
 * apple-app-site-association; the app declares them for Android.
 */
export const NATIVE_LINK_PATHS: readonly string[] = ["/dashboard", "/account/delete/confirm"];

export function isNativeLinkPath(pathname: string): boolean {
  return NATIVE_LINK_PATHS.some((root) => isUnder(pathname, root));
}

/** Same-origin addresses that are no page: the APIs and the stored images. */
export const NATIVE_RESOURCE_ROOTS: readonly string[] = ["/api", "/files"];

/** Whether a path of the dashboard host is a page of the app. */
export function isNativeAppPagePath(pathname: string): boolean {
  return pathname === "/" || NATIVE_APP_PAGE_ROOTS.some((root) => isUnder(pathname, root));
}

/** Whether a path of the dashboard host is an API or a stored file rather than a page. */
export function isNativeResourcePath(pathname: string): boolean {
  return NATIVE_RESOURCE_ROOTS.some((root) => isUnder(pathname, root));
}

/**
 * Same-origin paths that download a file instead of showing a page. The app
 * never loads them in a WebView: it asks the page to fetch the file (with
 * its cookies) and hand it over through `file.*`, then opens the native
 * preview or share sheet.
 */
export const NATIVE_DOWNLOAD_PATH_PATTERNS: readonly RegExp[] = [
  /^\/api\/reservations\/[^/]+\/contract\/?$/,
  /^\/api\/reservations\/[^/]+\/invoices\/[^/]+\/?$/,
  /^\/api\/inspections\/[^/]+\/report\/?$/,
  /^\/api\/purchase-invoices\/[^/]+\/?$/,
  /^\/api\/export(\/.*)?$/,
  /^\/api\/calendar\/ics\/?$/,
];

export function isNativeDownloadPath(pathname: string): boolean {
  return NATIVE_DOWNLOAD_PATH_PATTERNS.some((pattern) => pattern.test(pathname));
}

/**
 * Hosts where a purchase happens. The app never opens them: store rules
 * forbid selling the Louez subscription, AI credits or SMS packs inside the
 * app, and the web hides those entries in the app too.
 */
export const NATIVE_PURCHASE_HOSTS: readonly string[] = [
  "checkout.stripe.com",
  "billing.stripe.com",
];

/**
 * https hosts the app hands to the system (WhatsApp) rather than to its
 * in-app browser. The web leaves links to them to the app.
 */
export const NATIVE_SYSTEM_HOSTS: readonly string[] = ["wa.me", "api.whatsapp.com"];

// ---------------------------------------------------------------------------
// Requests (web → app, answered)
// ---------------------------------------------------------------------------

export type HapticStyle =
  | "selection"
  | "light"
  | "medium"
  | "heavy"
  | "success"
  | "warning"
  | "error";

export type PushPermissionStatus = "granted" | "denied" | "undetermined";

export type NativeFileMode = "preview" | "share";

export interface NativePushStatus {
  status: PushPermissionStatus;
  /** Expo push token (`ExponentPushToken[…]`), present once permission is granted. */
  token: string | null;
  /** Stable random id of this installation, to replace an older token of the same phone. */
  installationId: string;
  /** Model name for the "devices" list in notification settings, e.g. "iPhone 17". */
  deviceName: string | null;
}

export interface NativeRequestMap {
  /** Haptic feedback. Fire-and-forget on the web side; the result arrives anyway. */
  haptics: {
    params: { style: HapticStyle };
    result: null;
  };
  /** The system share sheet for a link or a text. */
  share: {
    params: { url?: string; text?: string; title?: string };
    result: { shared: boolean };
  };
  /**
   * Opens an https page outside the dashboard: `inApp` in an in-app browser
   * (SFSafariViewController / Custom Tabs), `system` in the default browser.
   */
  "browser.open": {
    params: { url: string; presentation: "inApp" | "system" };
    result: { opened: boolean };
  };
  /**
   * A flow that must leave the WebView and come back (Stripe Connect
   * onboarding). The flow's return URL is `${origin}${LOUEZ_NATIVE_RETURN_PATH}?to=<path>`;
   * the session ends when the browser reaches LOUEZ_NATIVE_RETURN_URL_PREFIX,
   * and the app loads `to` in the calling tab.
   */
  "browser.authSession": {
    params: { url: string };
    result: { type: "success" | "cancel" | "dismiss"; returnPath: string | null };
  };
  /** Current notification permission and token. Never prompts. */
  "push.getStatus": {
    params: Record<string, never>;
    result: NativePushStatus;
  };
  /** Asks the system permission (prompts once; afterwards returns the saved answer). */
  "push.requestPermission": {
    params: Record<string, never>;
    result: NativePushStatus;
  };
  /** Opens this app's page in the system settings (to allow notifications after a refusal). */
  "app.openSettings": {
    params: Record<string, never>;
    result: { opened: boolean };
  };
  /** Starts a file transfer from the page to the app. */
  "file.chunk.start": {
    params: { filename: string; mimeType: string; totalBytes: number };
    result: { transferId: string };
  };
  /** One base64 piece of at most LOUEZ_NATIVE_FILE_CHUNK_BYTES bytes, in order from 0. */
  "file.chunk.append": {
    params: { transferId: string; index: number; data: string };
    result: { receivedBytes: number };
  };
  "file.chunk.abort": {
    params: { transferId: string };
    result: null;
  };
  /** Shows a finished transfer: the native preview (PDF, image) or the share sheet. */
  "file.open": {
    params: { transferId: string; mode: NativeFileMode };
    result: { opened: boolean };
  };
  /**
   * Prints a finished PDF transfer, or a self-contained HTML document (styles
   * inlined, images with absolute https URLs) that the app renders to PDF.
   */
  print: {
    params: { transferId: string } | { html: string; title?: string };
    result: { printed: boolean };
  };
}

export type NativeRequestType = keyof NativeRequestMap;

export type NativeRequestParams<T extends NativeRequestType> = NativeRequestMap[T]["params"];
export type NativeRequestResult<T extends NativeRequestType> = NativeRequestMap[T]["result"];

/**
 * Requests that act for the person (show a sheet, leave the app, ask a
 * permission): the app runs them only right after a real tap, in the page and
 * on the WebView itself.
 */
export const NATIVE_USER_GESTURE_REQUESTS: readonly NativeRequestType[] = [
  "share",
  "browser.open",
  "browser.authSession",
  "push.requestPermission",
  "app.openSettings",
  "file.open",
  "print",
];

/** Minimum protocol version for each request. All are 1 today. */
export const NATIVE_REQUEST_SINCE: Record<NativeRequestType, number> = {
  haptics: 1,
  share: 1,
  "browser.open": 1,
  "browser.authSession": 1,
  "push.getStatus": 1,
  "push.requestPermission": 1,
  "app.openSettings": 1,
  "file.chunk.start": 1,
  "file.chunk.append": 1,
  "file.chunk.abort": 1,
  "file.open": 1,
  print: 1,
};

export interface NativeRequestMessage<T extends NativeRequestType = NativeRequestType> {
  channel: "louez";
  /** Unique per page load, chosen by the web. */
  id: string;
  type: T;
  params: NativeRequestParams<T>;
}

export type NativeErrorCode =
  | "invalid_params"
  | "unsupported"
  | "permission_denied"
  | "cancelled"
  | "too_large"
  | "not_allowed"
  | "failed";

// ---------------------------------------------------------------------------
// Shell signals (web → app, never answered)
// ---------------------------------------------------------------------------

export interface NativeShellSignalMap {
  /**
   * Sent after every page load and client-side navigation. The app uses it
   * to know the session (signed in or not, which user, which store), to
   * colour its chrome, and to reload the other tabs when the user or the
   * store changed in one of them.
   */
  page: {
    path: string;
    title: string;
    signedIn: boolean;
    userId: string | null;
    storeId: string | null;
    /** Public storefront address, for "Share my store" in the Create sheet. */
    storeUrl: string | null;
    theme: "light" | "dark";
    locale: string;
    /** Page background colour (any CSS colour), for the area around the WebView. */
    background: string;
  };
  /** The page wants the tab bar out of the way (a save bar, a full-screen form, the chat input). */
  chrome: { tabBarHidden: boolean };
  /** A dialog, sheet or drawer opened or closed in the page. */
  overlay: { open: boolean };
  /** Whether the page is scrolled to its top (Android pull-to-refresh only works there). */
  scroll: { atTop: boolean };
  /** Reservation requests waiting for an answer in the store shown: the Reservations tab badge. */
  badge: { pendingReservations: number };
  /**
   * Reservation requests waiting over every store of the account: the app icon
   * badge, as a push sets it. An app that does not know this signal badges its
   * icon with `badge`.
   */
  appBadge: { pendingReservations: number };
}

export type NativeShellSignalType = keyof NativeShellSignalMap;

export interface NativeShellSignalMessage<T extends NativeShellSignalType = NativeShellSignalType> {
  channel: "louez-shell";
  type: T;
  params: NativeShellSignalMap[T];
}

// ---------------------------------------------------------------------------
// App → web messages (LOUEZ_NATIVE_EVENT detail)
// ---------------------------------------------------------------------------

export type NativeToWebMessage =
  /** The request was received and is being handled (sent at once). */
  | { type: "accepted"; id: string }
  | { type: "response"; id: string; ok: true; result: unknown }
  | { type: "response"; id: string; ok: false; error: { code: NativeErrorCode; message?: string } }
  /** The tab of this page was tapped again while already on its root. */
  | { type: "tab.reselected" }
  /** Android back (or a native close) while the page reported an open overlay: close the top one. */
  | { type: "overlay.close" }
  /** The app came back to the foreground after `awaySeconds`. */
  | { type: "app.foreground"; awaySeconds: number }
  /** A notification arrived while the app was open (the app also shows it). */
  | { type: "push.received"; url: string | null }
  /**
   * The app stopped a navigation to a download path (`isNativeDownloadPath`)
   * of this page's origin: fetch it with the page's cookies and hand it over
   * through `file.*`, then `file.open` in "preview" mode.
   */
  | { type: "file.download"; url: string };

/**
 * What a native push notification carries in its `data` (server → app).
 * `url` is a dashboard path with `?store=<storeId>` so a user with several
 * stores lands in the right one.
 */
export interface NativePushData {
  url: string;
  storeId: string;
  /** Notification event type, e.g. "reservation_new". */
  event: string;
}

/** What `window.LouezNative` exposes to the page. */
export interface LouezNativeGlobal {
  platform: NativePlatform;
  appVersion: string;
  protocolVersion: number;
  postMessage(message: string): void;
  receive(message: NativeToWebMessage): void;
}

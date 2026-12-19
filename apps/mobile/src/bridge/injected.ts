/**
 * The script the app runs in each dashboard page before the page's own
 * scripts (main frame only), and the small scripts it runs later. Pure (no
 * React Native import) for `node --test`, where the script itself runs in a
 * sandbox (injected.test.ts).
 *
 * The injected script:
 * - defines `window.LouezNative` (the contract's `LouezNativeGlobal`), frozen;
 * - wraps every message in an envelope carrying this WebView's nonce, kept in
 *   its closure (envelope.ts);
 * - lets requests that act for the user (share, open a browser, print, show
 *   a file, ask a permission) through only within a minute of a real tap or
 *   key press: a third-party script or an injection in the page cannot use
 *   them on its own (answered `not_allowed`);
 * - marks `<html data-native-app>` and sets the two inset CSS variables;
 * - Android: reports whether the page is scrolled to its top (pull to
 *   refresh), from the window or whichever element scrolls;
 * - reloads a page restored from the back/forward cache (its bridge state
 *   and data would be stale);
 * - turns a click on a same-origin link that the app handles natively
 *   (another tab's page, a full-screen or signed-out page, a download) into
 *   a full navigation, so the app's navigation decision sees it: the
 *   dashboard's client-side router would otherwise keep it in this WebView.
 */
import type { ScreenKind } from "../navigation";
import { MAX_ENVELOPE_LENGTH } from "./envelope";
import {
  LOUEZ_NATIVE_BOTTOM_INSET_VAR,
  LOUEZ_NATIVE_EVENT,
  LOUEZ_NATIVE_HTML_ATTRIBUTE,
  LOUEZ_NATIVE_PROTOCOL_VERSION,
  LOUEZ_NATIVE_TOP_INSET_VAR,
  NATIVE_APP_PAGE_ROOTS,
  NATIVE_DOWNLOAD_PATH_PATTERNS,
  NATIVE_FULL_SCREEN_PATHS,
  NATIVE_RESOURCE_ROOTS,
  NATIVE_SIGNED_OUT_PATHS,
  NATIVE_TAB_ROOTS,
  type NativePlatform,
  type NativeRequestType,
  type NativeTabId,
  type NativeToWebMessage,
} from "./protocol";

/** Requests that need a recent real tap or key press. */
export const GESTURE_REQUIRED: readonly NativeRequestType[] = [
  "share",
  "browser.open",
  "browser.authSession",
  "push.requestPermission",
  "file.open",
  "print",
];

/** How long a tap keeps allowing those requests (a fetch or a render may run in between). */
export const GESTURE_WINDOW_MS = 60_000;

export interface Insets {
  top: number;
  bottom: number;
}

const px = (value: number) => `${Math.max(0, Math.round(Number.isFinite(value) ? value : 0))}px`;

export function buildInjectedScript(options: {
  origin: string;
  platform: NativePlatform;
  appVersion: string;
  nonce: string;
  insets: Insets;
  /** The screen this WebView is, and its tab (links to other tabs leave it). */
  screen: ScreenKind;
  tab: NativeTabId | null;
}): string {
  const gestureRequired: Record<string, true> = {};
  for (const type of GESTURE_REQUIRED) gestureRequired[type] = true;
  const json = JSON.stringify;

  return `(function () {
  if (window.top !== window.self) return;
  if (location.origin !== ${json(options.origin)} || window.LouezNative) return;
  var under = function (path, root) {
    return path === root || path.indexOf(root + '/') === 0;
  };
  var underAny = function (path, roots) {
    for (var i = 0; i < roots.length; i++) if (under(path, roots[i])) return true;
    return false;
  };
  var APP_PAGES = ${json(NATIVE_APP_PAGE_ROOTS)};
  var RESOURCES = ${json(NATIVE_RESOURCE_ROOTS)};
  var pathOf = function (pathname) {
    return pathname.replace(/\\/+$/, '') || '/';
  };
  var isAppPage = function (path) {
    return path === '/' || underAny(path, APP_PAGES);
  };
  // A storefront or another page of the host that is no part of the app: no bridge.
  if (!isAppPage(pathOf(location.pathname))) return;
  var nonce = ${json(options.nonce)};
  var platform = ${json(options.platform)};
  var transport = window.ReactNativeWebView;
  if (!transport || typeof transport.postMessage !== 'function') return;
  var post = transport.postMessage.bind(transport);
  var EVENT = ${json(LOUEZ_NATIVE_EVENT)};
  var GESTURE_REQUIRED = ${json(gestureRequired)};
  var GESTURE_WINDOW_MS = ${GESTURE_WINDOW_MS};
  var lastGestureAt = 0;
  var noteGesture = function (event) {
    if (event && event.isTrusted) lastGestureAt = Date.now();
  };
  ['pointerdown', 'touchend', 'click', 'keydown'].forEach(function (type) {
    window.addEventListener(type, noteGesture, { capture: true, passive: true });
  });
  var hasRecentGesture = function () {
    if (lastGestureAt && Date.now() - lastGestureAt <= GESTURE_WINDOW_MS) return true;
    try {
      return !!(navigator.userActivation && navigator.userActivation.isActive);
    } catch (e) {
      return false;
    }
  };
  var dispatch = function (message) {
    window.dispatchEvent(new CustomEvent(EVENT, { detail: message }));
  };
  var MAX_ENVELOPE_LENGTH = ${MAX_ENVELOPE_LENGTH};
  var send = function (text) {
    var envelope = JSON.stringify({ louezNonce: nonce, body: text });
    // The app drops a longer envelope unread: never sent, so it is answered here.
    if (envelope.length > MAX_ENVELOPE_LENGTH) return false;
    post(envelope);
    return true;
  };
  var postMessage = function (message) {
    var text = String(message);
    var parsed = null;
    try {
      parsed = JSON.parse(text);
    } catch (e) {}
    var isRequest = parsed && parsed.channel === 'louez' && typeof parsed.id === 'string';
    var refuse = function (code, message) {
      var id = parsed.id;
      setTimeout(function () {
        dispatch({ type: 'response', id: id, ok: false, error: { code: code, message: message } });
      }, 0);
    };
    if (isRequest && GESTURE_REQUIRED[parsed.type] === true && !hasRecentGesture()) {
      refuse('not_allowed', parsed.type + ' needs a tap from the user');
      return;
    }
    if (!send(text) && isRequest) refuse('too_large', 'The message is too large for the app');
  };
  Object.defineProperty(window, 'LouezNative', {
    value: Object.freeze({
      platform: platform,
      appVersion: ${json(options.appVersion)},
      protocolVersion: ${LOUEZ_NATIVE_PROTOCOL_VERSION},
      postMessage: postMessage,
      receive: function (message) {
        dispatch(message);
      }
    }),
    enumerable: true,
    configurable: false,
    writable: false
  });

  var insets = { top: ${json(px(options.insets.top))}, bottom: ${json(px(options.insets.bottom))} };
  var applyRoot = function () {
    var root = document.documentElement;
    if (!root) return;
    if (root.getAttribute(${json(LOUEZ_NATIVE_HTML_ATTRIBUTE)}) !== platform) {
      root.setAttribute(${json(LOUEZ_NATIVE_HTML_ATTRIBUTE)}, platform);
    }
    // The app updates the variables later (setInsetsScript): the last values
    // seen are kept, and put back if the page rewrites its root's style.
    var style = root.style;
    var top = style.getPropertyValue(${json(LOUEZ_NATIVE_TOP_INSET_VAR)});
    var bottom = style.getPropertyValue(${json(LOUEZ_NATIVE_BOTTOM_INSET_VAR)});
    if (top) insets.top = top;
    else style.setProperty(${json(LOUEZ_NATIVE_TOP_INSET_VAR)}, insets.top);
    if (bottom) insets.bottom = bottom;
    else style.setProperty(${json(LOUEZ_NATIVE_BOTTOM_INSET_VAR)}, insets.bottom);
  };
  var watchRoot = function () {
    applyRoot();
    if (typeof MutationObserver === 'function' && document.documentElement) {
      new MutationObserver(applyRoot).observe(document.documentElement, {
        attributes: true,
        attributeFilter: [${json(LOUEZ_NATIVE_HTML_ATTRIBUTE)}, 'style']
      });
    }
  };
  if (document.documentElement) watchRoot();
  else document.addEventListener('DOMContentLoaded', watchRoot, { once: true });

  window.addEventListener('pageshow', function (event) {
    if (event.persisted) location.reload();
  });

  var SCREEN = ${json(options.screen)};
  var TAB = ${json(options.tab)};
  var TAB_ROOTS = ${json(NATIVE_TAB_ROOTS)};
  var SIGNED_OUT = ${json(NATIVE_SIGNED_OUT_PATHS)};
  var FULL_SCREEN = ${json(NATIVE_FULL_SCREEN_PATHS)};
  var DOWNLOADS = [${NATIVE_DOWNLOAD_PATH_PATTERNS.map((pattern) => pattern.toString()).join(", ")}];
  var ownerTab = function (path) {
    if (path === TAB_ROOTS.home) return 'home';
    if (under(path, TAB_ROOTS.reservations)) return 'reservations';
    if (under(path, TAB_ROOTS.customers)) return 'customers';
    if (under(path, TAB_ROOTS.menu)) return 'menu';
    return null;
  };
  var handledByApp = function (path) {
    for (var i = 0; i < DOWNLOADS.length; i++) if (DOWNLOADS[i].test(path)) return true;
    // The in-app browser, never a client-side navigation of this WebView.
    if (!isAppPage(path) && !underAny(path, RESOURCES)) return true;
    if (SCREEN === 'tab') {
      if (underAny(path, SIGNED_OUT) || underAny(path, FULL_SCREEN)) return true;
      var owner = ownerTab(path);
      return owner !== null && owner !== TAB;
    }
    if (SCREEN === 'full-screen') return under(path, '/dashboard') || underAny(path, SIGNED_OUT);
    return false;
  };
  window.addEventListener('click', function (event) {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    var link = event.target && event.target.closest ? event.target.closest('a[href]') : null;
    if (!link || link.hasAttribute('download')) return;
    var target = link.getAttribute('target');
    if (target && target !== '_self') return;
    var url;
    try {
      url = new URL(link.getAttribute('href'), location.href);
    } catch (e) {
      return;
    }
    if (url.origin !== location.origin) return;
    if (!handledByApp(pathOf(url.pathname))) return;
    event.preventDefault();
    location.assign(url.href);
  }, true);

  if (platform === 'android') {
    var lastAtTop = true;
    var reportScroll = function (event) {
      var target = event && event.target;
      var top = 0;
      if (!target || target === document || target === document.documentElement || target === window) {
        top = window.scrollY || (document.scrollingElement ? document.scrollingElement.scrollTop : 0);
      } else if (typeof target.scrollTop === 'number') {
        top = target.scrollTop;
      }
      var atTop = top <= 0;
      if (atTop === lastAtTop) return;
      lastAtTop = atTop;
      send(JSON.stringify({ channel: 'louez-shell', type: 'scroll', params: { atTop: atTop } }));
    };
    window.addEventListener('scroll', reportScroll, { capture: true, passive: true });
  }
})();
true;`;
}

/**
 * Delivers one app → web message. Checked where it runs: the answer to a
 * slow request can land after the WebView moved to another page, and only a
 * dashboard page with the bridge the app installed may receive it.
 */
export function deliverScript(message: NativeToWebMessage, origin: string): string {
  return `(function(){if(window.top!==window.self||location.origin!==${JSON.stringify(origin)})return;var n=window.LouezNative;if(!n||!Object.isFrozen(n)||typeof n.receive!=='function')return;n.receive(${JSON.stringify(message)});})();true;`;
}

/** Updates the two inset CSS variables of the loaded page. */
export function setInsetsScript(insets: Insets): string {
  const top = JSON.stringify(px(insets.top));
  const bottom = JSON.stringify(px(insets.bottom));
  return `(function(){var r=document.documentElement;if(!r)return;r.style.setProperty(${JSON.stringify(LOUEZ_NATIVE_TOP_INSET_VAR)},${top});r.style.setProperty(${JSON.stringify(LOUEZ_NATIVE_BOTTOM_INSET_VAR)},${bottom});})();true;`;
}

/** Opens a page of the dashboard in this WebView (a full navigation). */
export function navigateScript(url: string): string {
  return `(function(){location.assign(${JSON.stringify(url)});})();true;`;
}

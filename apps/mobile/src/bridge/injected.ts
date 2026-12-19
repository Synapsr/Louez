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
 *   and data would be stale).
 */
import {
  LOUEZ_NATIVE_BOTTOM_INSET_VAR,
  LOUEZ_NATIVE_EVENT,
  LOUEZ_NATIVE_HTML_ATTRIBUTE,
  LOUEZ_NATIVE_PROTOCOL_VERSION,
  LOUEZ_NATIVE_TOP_INSET_VAR,
  type NativePlatform,
  type NativeRequestType,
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
}): string {
  const gestureRequired: Record<string, true> = {};
  for (const type of GESTURE_REQUIRED) gestureRequired[type] = true;
  const json = JSON.stringify;

  return `(function () {
  if (window.top !== window.self) return;
  if (location.origin !== ${json(options.origin)} || window.LouezNative) return;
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
  var send = function (text) {
    post(JSON.stringify({ louezNonce: nonce, body: text }));
  };
  var postMessage = function (message) {
    var text = String(message);
    var parsed = null;
    try {
      parsed = JSON.parse(text);
    } catch (e) {}
    if (
      parsed && parsed.channel === 'louez' && typeof parsed.id === 'string' &&
      GESTURE_REQUIRED[parsed.type] === true && !hasRecentGesture()
    ) {
      var id = parsed.id;
      setTimeout(function () {
        dispatch({
          type: 'response',
          id: id,
          ok: false,
          error: { code: 'not_allowed', message: parsed.type + ' needs a tap from the user' }
        });
      }, 0);
      return;
    }
    send(text);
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

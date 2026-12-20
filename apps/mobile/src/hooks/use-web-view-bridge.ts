import * as Crypto from "expo-crypto";
import { type RefObject, useCallback, useEffect, useState } from "react";
import type { WebView, WebViewMessageEvent } from "react-native-webview";

import { type RequestContext, handleRequest, isScreenReaderOn } from "../bridge/handlers";
import { createBridgeNonce, openEnvelope } from "../bridge/envelope";
import { type DocumentScope, MODAL_REQUESTS } from "../bridge/request-gate";
import { deliverScript } from "../bridge/injected";
import { type NativeToWebMessage, isNativeAppPagePath } from "../bridge/protocol";
import { readBridgeMessage } from "../bridge/validate";
import { BACKEND_ORIGIN, DEV_HTTP_ORIGIN } from "../config";
import { applySignal, mayPresentFrom } from "../shell-actions";
import type { ScreenKey } from "../shell-state";
import { normalizePath, parseUrl } from "../url";

/** Resolves two frames later: the view commands sent before then have run. */
function afterTwoFrames(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  });
}

export interface WebViewBridge {
  /**
   * This mount's nonce: a new WebView (a retry, a lost renderer) gets a new
   * one, and messages of the previous one no longer open. Null when the
   * phone gave no secure random value: no bridge at all then.
   */
  nonce: string | null;
  deliver(message: NativeToWebMessage): void;
  onMessage(event: WebViewMessageEvent): void;
  /** A real touch on the WebView (its container's touch events). */
  onTouch(): void;
  /** A real touch on this page in the last seconds (or a screen reader drives the page). */
  hasRecentTouch(): boolean;
  /** The same on the WebView, whatever page it showed then (a tap's redirects). */
  hasRecentViewTouch(): boolean;
}

/**
 * The page ↔ app channel of one WebView: only messages of the dashboard's
 * origin, in an envelope with this WebView's nonce, and valid to the letter
 * reach the shell. A request is answered `accepted` at once, then with its
 * `response`, unless the WebView moved to another document meanwhile.
 */
export function useWebViewBridge(options: {
  screen: ScreenKey;
  ref: RefObject<WebView<object> | null>;
  context: Omit<RequestContext, "touches" | "isCurrent">;
  /** The WebView's mount (its React key). */
  mountKey: number;
  /** The document shown, moved on by useWebViewPage. */
  scope: DocumentScope;
}): WebViewBridge {
  const { screen, ref, context, mountKey, scope } = options;
  const { touches } = scope;
  const [mount, setMount] = useState(() => ({
    key: mountKey,
    nonce: createBridgeNonce(Crypto.randomUUID),
  }));
  let { nonce } = mount;
  if (mount.key !== mountKey) {
    nonce = createBridgeNonce(Crypto.randomUUID);
    setMount({ key: mountKey, nonce });
  }

  const deliver = useCallback(
    (message: NativeToWebMessage) => {
      ref.current?.injectJavaScript(deliverScript(message, BACKEND_ORIGIN));
    },
    [ref],
  );

  const onMessage = useCallback(
    (event: WebViewMessageEvent) => {
      if (!nonce) return;
      // The main frame's address when the message was sent: a page of the app only.
      const sender = parseUrl(event.nativeEvent.url);
      if (sender?.origin !== BACKEND_ORIGIN || !isNativeAppPagePath(normalizePath(sender.path)))
        return;
      const body = openEnvelope(event.nativeEvent.data, nonce);
      if (body === null) return;
      const message = readBridgeMessage(body, { allowHttpOrigin: DEV_HTTP_ORIGIN });
      if (!message) return;
      switch (message.kind) {
        case "signal":
          applySignal(screen, message.signal);
          return;
        case "invalid":
          if (message.id) {
            deliver({
              type: "response",
              id: message.id,
              ok: false,
              error: { code: message.code },
            });
          }
          return;
        case "request": {
          const { request } = message;
          const { id } = request;
          const isCurrent = scope.current();
          deliver({ type: "accepted", id });
          // Android sends nothing to its views while another screen (the share
          // sheet, a viewer, the in-app browser) covers the app: the page gets
          // its `accepted` before one opens, not once it is closed.
          const modal = MODAL_REQUESTS.has(request.type);
          (modal ? afterTwoFrames() : Promise.resolve())
            .then(() => {
              if (!isCurrent()) return null;
              // Shown over the app only from the screen on top: a page out of
              // sight (a file that arrived after a tab switch) opens nothing.
              if (modal && !mayPresentFrom(screen)) {
                return { ok: false as const, code: "cancelled" as const, message: "Not on screen" };
              }
              return handleRequest(request, { ...context, touches, isCurrent });
            })
            .then((outcome) => {
              // The page that asked is gone: nobody waits for the answer.
              if (!outcome || !isCurrent()) return;
              deliver(
                outcome.ok
                  ? { type: "response", id, ok: true, result: outcome.result }
                  : {
                      type: "response",
                      id,
                      ok: false,
                      error: { code: outcome.code, message: outcome.message },
                    },
              );
            })
            .catch(() => {});
        }
      }
    },
    [nonce, screen, deliver, context, touches, scope],
  );

  // The WebView is gone: what its documents asked for is dropped.
  useEffect(() => () => scope.next(), [scope]);

  const onTouch = useCallback(() => scope.touched(), [scope]);
  const hasRecentTouch = useCallback(() => touches.recent() || isScreenReaderOn(), [touches]);
  const hasRecentViewTouch = useCallback(
    () => scope.viewTouches.recent() || isScreenReaderOn(),
    [scope],
  );

  return { nonce, deliver, onMessage, onTouch, hasRecentTouch, hasRecentViewTouch };
}

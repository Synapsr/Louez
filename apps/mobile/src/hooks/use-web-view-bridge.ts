import * as Crypto from "expo-crypto";
import { type RefObject, useCallback, useState } from "react";
import type { WebView, WebViewMessageEvent } from "react-native-webview";

import { type RequestContext, handleRequest, isScreenReaderOn } from "../bridge/handlers";
import { createBridgeNonce, openEnvelope } from "../bridge/envelope";
import { MODAL_REQUESTS, TouchClock } from "../bridge/request-gate";
import { deliverScript } from "../bridge/injected";
import { type NativeToWebMessage, isNativeAppPagePath } from "../bridge/protocol";
import { readBridgeMessage } from "../bridge/validate";
import { BACKEND_ORIGIN, DEV_HTTP_ORIGIN } from "../config";
import { applySignal } from "../shell-actions";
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
  /** A real touch in the last seconds (or a screen reader drives the page). */
  hasRecentTouch(): boolean;
}

/**
 * The page ↔ app channel of one WebView: only messages of the dashboard's
 * origin, in an envelope with this WebView's nonce, and valid to the letter
 * reach the shell. A request is answered `accepted` at once, then with its
 * `response`.
 */
export function useWebViewBridge(options: {
  screen: ScreenKey;
  ref: RefObject<WebView<object> | null>;
  context: Omit<RequestContext, "touches">;
  /** The WebView's mount (its React key). */
  mountKey: number;
}): WebViewBridge {
  const { screen, ref, context, mountKey } = options;
  const [mount, setMount] = useState(() => ({
    key: mountKey,
    nonce: createBridgeNonce(Crypto.randomUUID),
  }));
  const [touches] = useState(() => new TouchClock());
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
          deliver({ type: "accepted", id });
          // Android sends nothing to its views while another screen (the share
          // sheet, a viewer, the in-app browser) covers the app: the page gets
          // its `accepted` before one opens, not once it is closed.
          (MODAL_REQUESTS.has(request.type) ? afterTwoFrames() : Promise.resolve())
            .then(() => handleRequest(request, { ...context, touches }))
            .then((outcome) =>
              deliver(
                outcome.ok
                  ? { type: "response", id, ok: true, result: outcome.result }
                  : {
                      type: "response",
                      id,
                      ok: false,
                      error: { code: outcome.code, message: outcome.message },
                    },
              ),
            )
            .catch(() => {});
        }
      }
    },
    [nonce, screen, deliver, context, touches],
  );

  const onTouch = useCallback(() => touches.touched(), [touches]);
  const hasRecentTouch = useCallback(() => touches.recent() || isScreenReaderOn(), [touches]);

  return { nonce, deliver, onMessage, onTouch, hasRecentTouch };
}

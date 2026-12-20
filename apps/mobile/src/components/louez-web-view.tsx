import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Platform, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import WebView from "react-native-webview";
import type { DataDetectorTypes } from "react-native-webview/lib/WebViewTypes";

import { dropTransfersOf } from "../bridge/handlers";
import { buildInjectedScript, setInsetsScript } from "../bridge/injected";
import { DocumentScope } from "../bridge/request-gate";
import {
  APP_VERSION,
  BACKEND_ORIGIN,
  PLATFORM,
  USER_AGENT_SUFFIX,
  WEBVIEW_DEBUGGING,
} from "../config";
import { useKeyboardHeight } from "../hooks/use-keyboard-height";
import { useNavigationPolicy } from "../hooks/use-navigation-policy";
import { useOnline } from "../hooks/use-online";
import { usePalette } from "../hooks/use-palette";
import { useWebViewBridge } from "../hooks/use-web-view-bridge";
import { useWebViewInsets } from "../hooks/use-web-view-insets";
import { useWebViewPage } from "../hooks/use-web-view-page";
import { useStrings } from "../i18n/use-strings";
import { type ScreenKey, kindOf, tabOf } from "../shell-state";
import { useShell } from "../shell-store";
import { keyboardCover } from "../tab-bar-layout";
import { webViews } from "../webview-registry";
import { ErrorView } from "./error-view";
import { OfflineBanner } from "./offline-banner";
import { RefreshFrame } from "./refresh-frame";

/** Every URL reaches the shell's own decision (the library would hand some to the system). */
const ORIGIN_WHITELIST = ["*"];

/**
 * No phone-number or address links added by iOS (the page has its own).
 * Always an array: Android's native props read it as one and crash on a string.
 */
const NO_DATA_DETECTORS: DataDetectorTypes[] = ["none"];

/** No default error text from the library (English, unstyled): ErrorView shows the error. */
const renderEmptyError = () => <View />;

interface LouezWebViewProps {
  screen: ScreenKey;
  /** The first page (`/dashboard…`). */
  initialPath: string;
}

/**
 * One dashboard WebView: a tab, the signed-out page or the full-screen page.
 * It draws edge to edge; the page pads itself with the inset variables.
 */
export const LouezWebView = ({ screen, initialPath }: LouezWebViewProps) => {
  const ref = useRef<WebView<object>>(null);
  const [owner] = useState(() => `${screen}:${Math.random().toString(36).slice(2)}`);
  const { palette, background } = usePalette();
  const strings = useStrings();
  const online = useOnline();
  const insets = useWebViewInsets(screen);
  const insetsRef = useRef(insets);
  const keyboardHeight = useKeyboardHeight();
  const safeAreaBottom = useSafeAreaInsets().bottom;
  const aboveKeyboard = keyboardCover({ keyboardHeight, safeAreaBottom, platform: PLATFORM });
  const atTop = useShell((state) => state.atTop[screen] !== false);
  const overlayOpen = useShell((state) => state.overlayOpen[screen] === true);
  const tab = tabOf(screen);
  const request = useShell((state) => (tab ? state.requests[tab] : undefined));

  const onPageLoaded = useCallback(() => {
    ref.current?.injectJavaScript(setInsetsScript(insetsRef.current));
  }, []);
  const [scope] = useState(() => new DocumentScope());
  const page = useWebViewPage({ screen, ref, initialPath, onPageLoaded, owner, scope });
  const { open } = page;
  const context = useMemo(() => ({ owner, openPage: open }), [owner, open]);
  const bridge = useWebViewBridge({ screen, ref, context, mountKey: page.mount.key, scope });
  const policy = useNavigationPolicy(screen, {
    open,
    canGoBack: page.canGoBack,
    goBack: page.goBack,
    hasLoaded: page.hasLoaded,
    hasRecentTouch: bridge.hasRecentTouch,
    hasRecentViewTouch: bridge.hasRecentViewTouch,
  });

  // The script stays the same for the life of a WebView: on iOS a new script
  // re-registers the message handler, and the open page's bridge then fails
  // (InvalidAccessError) until it reloads. It starts with the insets of its
  // mount (a new WebView, a new nonce); later ones go through setInsetsScript.
  const [mountInsets, setMountInsets] = useState({ nonce: bridge.nonce, ...insets });
  let startInsets = mountInsets;
  if (mountInsets.nonce !== bridge.nonce) {
    startInsets = { nonce: bridge.nonce, ...insets };
    setMountInsets(startInsets);
  }
  const script = useMemo(
    () =>
      bridge.nonce
        ? buildInjectedScript({
            origin: BACKEND_ORIGIN,
            platform: PLATFORM,
            appVersion: APP_VERSION,
            nonce: bridge.nonce,
            insets: { top: startInsets.top, bottom: startInsets.bottom },
            screen: kindOf(screen),
            tab,
          })
        : undefined,
    [bridge.nonce, startInsets.top, startInsets.bottom, screen, tab],
  );

  // The insets follow the tab bar, the keyboard and rotation, live.
  useEffect(() => {
    insetsRef.current = { top: insets.top, bottom: insets.bottom };
    ref.current?.injectJavaScript(setInsetsScript(insetsRef.current));
  }, [insets.top, insets.bottom]);

  // A page asked for this tab (a link from another tab, a notification).
  const handledRequest = useRef(request?.seq ?? 0);
  useEffect(() => {
    if (!request || request.seq <= handledRequest.current) return;
    handledRequest.current = request.seq;
    open(request.path);
  }, [request, open]);

  const { deliver } = bridge;
  const { retry, reload, canGoBack, currentPath, hasLoaded } = page;
  useEffect(
    () =>
      webViews.register(screen, {
        deliver,
        open,
        reload,
        canGoBack,
        goBack: () => ref.current?.goBack(),
        currentPath,
        hasLoaded,
        // iOS: the memory caches and, with `storage`, the disk cache, local
        // and session storage, IndexedDB (not the cookies). Android: the HTTP
        // cache only (in memory, and with `storage` on disk).
        clearData: (storage) => ref.current?.clearCache?.(storage),
      }),
    [screen, deliver, open, reload, canGoBack, currentPath, hasLoaded],
  );

  // Files this WebView's pages handed over go with it.
  useEffect(() => () => dropTransfersOf(owner), [owner]);

  return (
    <View
      // Android: the page ends above the keyboard (keyboardCover).
      style={[styles.fill, { backgroundColor: background, paddingBottom: aboveKeyboard }]}
      // Real touches only: what the app's own check of a request reads.
      onTouchStart={bridge.onTouch}
      onTouchEnd={bridge.onTouch}
    >
      <RefreshFrame
        enabled={atTop && !overlayOpen && page.loaded && !page.failed}
        refreshing={page.refreshing}
        onRefresh={page.refresh}
        offset={insets.top}
        color={palette.accent}
        background={palette.surface}
      >
        <WebView
          key={page.mount.key}
          ref={ref}
          source={{ uri: page.mount.url }}
          style={[styles.fill, { backgroundColor: background }]}
          containerStyle={{ backgroundColor: background }}
          applicationNameForUserAgent={USER_AGENT_SUFFIX}
          injectedJavaScriptBeforeContentLoaded={script}
          injectedJavaScriptBeforeContentLoadedForMainFrameOnly
          // Android runs the script above at the start of the page, which can
          // come too early: this second copy (a no-op once installed) runs at its end.
          injectedJavaScript={script}
          injectedJavaScriptForMainFrameOnly
          onMessage={bridge.onMessage}
          originWhitelist={ORIGIN_WHITELIST}
          onShouldStartLoadWithRequest={policy.onShouldStartLoadWithRequest}
          setSupportMultipleWindows
          // window.open only from a tap; onOpenWindow also wants a touch the app saw.
          javaScriptCanOpenWindowsAutomatically={false}
          onOpenWindow={policy.onOpenWindow}
          onLoadStart={page.handlers.onLoadStart}
          onLoadEnd={page.handlers.onLoadEnd}
          onError={page.handlers.onError}
          onHttpError={page.handlers.onHttpError}
          renderError={renderEmptyError}
          onNavigationStateChange={(event) => {
            page.handlers.onNavigationStateChange(event);
            policy.onPageReached(event);
          }}
          onContentProcessDidTerminate={page.handlers.onContentProcessDidTerminate}
          onRenderProcessGone={page.handlers.onRenderProcessGone}
          // One cookie store for every WebView: one session.
          sharedCookiesEnabled
          // No third-party cookies (Android; iOS blocks them already): no
          // frame of the dashboard's pages needs any. Stripe runs in a
          // browser session or the in-app browser, and Gleap keeps its
          // session in the page's own storage.
          thirdPartyCookiesEnabled={false}
          allowsBackForwardNavigationGestures
          pullToRefreshEnabled={Platform.OS === "ios" && !overlayOpen}
          refreshControlLightMode={palette.scheme === "dark"}
          contentInsetAdjustmentBehavior="never"
          automaticallyAdjustContentInsets={false}
          allowsLinkPreview={false}
          dataDetectorTypes={NO_DATA_DETECTORS}
          allowsInlineMediaPlayback
          mediaCapturePermissionGrantType="deny"
          geolocationEnabled={false}
          // keyboardDisplayRequiresUserAction keeps its default: turning it off
          // replaces a private WebKit method on iOS (App Store guideline 2.5.1).
          // A field focused by a script shows the keyboard once tapped.
          nestedScrollEnabled={Platform.OS === "android"}
          overScrollMode="content"
          // No file:// access from pages, no plain http inside https pages.
          allowFileAccess={false}
          allowFileAccessFromFileURLs={false}
          allowUniversalAccessFromFileURLs={false}
          mixedContentMode="never"
          webviewDebuggingEnabled={WEBVIEW_DEBUGGING}
          accessibilityElementsHidden={page.failed}
          importantForAccessibility={page.failed ? "no-hide-descendants" : "auto"}
        />
      </RefreshFrame>
      {!page.loaded && !page.failed && (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.center]}>
          <ActivityIndicator color={palette.textMuted} />
        </View>
      )}
      {page.failed && (
        <ErrorView
          offline={!online}
          strings={strings}
          palette={palette}
          background={background}
          onRetry={retry}
        />
      )}
      {!online && !page.failed && (
        <OfflineBanner title={strings.offlineTitle} palette={palette} top={insets.top} />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { alignItems: "center", justifyContent: "center" },
});

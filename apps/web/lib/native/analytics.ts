import {
  LOUEZ_NATIVE_HTML_ATTRIBUTE,
  type NativePlatform,
  parseLouezAppUserAgent,
} from "./protocol";

/** Where an event comes from: a browser, or the Louez app on a phone. */
export type AnalyticsPlatform = "web" | NativePlatform;

export interface NativeAnalyticsProperties {
  platform: AnalyticsPlatform;
  /** The app's version, inside the Louez app only. */
  native_app_version?: string;
}

const isNativePlatform = (value: string | null | undefined): value is NativePlatform =>
  value === "ios" || value === "android";

/**
 * The analytics super properties (`platform`, `native_app_version`): from the
 * `<html data-native-app>` the server rendered, the bridge's own values, or
 * the user agent, in that order.
 */
export function nativeAnalyticsProperties(source: {
  htmlPlatform: string | null;
  bridge: { platform?: string; appVersion?: string } | null;
  userAgent: string;
}): NativeAnalyticsProperties {
  const fromUserAgent = parseLouezAppUserAgent(source.userAgent);
  const platform = isNativePlatform(source.htmlPlatform)
    ? source.htmlPlatform
    : isNativePlatform(source.bridge?.platform)
      ? source.bridge.platform
      : (fromUserAgent?.platform ?? null);
  if (!platform) return { platform: "web" };
  const version = source.bridge?.appVersion ?? fromUserAgent?.appVersion;
  return version ? { platform, native_app_version: version } : { platform };
}

/** `nativeAnalyticsProperties` for this page. */
export function readNativeAnalyticsProperties(): NativeAnalyticsProperties {
  if (typeof window === "undefined") return { platform: "web" };
  return nativeAnalyticsProperties({
    htmlPlatform: document.documentElement.getAttribute(LOUEZ_NATIVE_HTML_ATTRIBUTE),
    bridge: window.LouezNative ?? null,
    userAgent: navigator.userAgent,
  });
}

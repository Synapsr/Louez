import {
  LOUEZ_NATIVE_COOKIE,
  type NativePlatform,
  parseLouezAppUserAgent,
} from "@/lib/native/protocol";

/**
 * Where a page runs: a browser, or a WebView of the Louez native app. Read on
 * the server from the request (getNativeAppContext) and handed to the client
 * through NativeAppProvider, so the first paint already matches.
 */
export type NativeAppContext =
  | {
      isNativeApp: true;
      platform: NativePlatform;
      /** Unknown when only the marker cookie told the app apart (the User-Agent lost its suffix). */
      appVersion: string | null;
      protocolVersion: number | null;
    }
  | { isNativeApp: false; platform: null; appVersion: null; protocolVersion: null };

export const BROWSER_CONTEXT: NativeAppContext = Object.freeze({
  isNativeApp: false,
  platform: null,
  appVersion: null,
  protocolVersion: null,
});

/** The marker cookie's lifetime: renewed by every page the app loads. */
export const LOUEZ_NATIVE_COOKIE_MAX_AGE = 60 * 60 * 24 * 30;

const isNativePlatform = (value: string | null | undefined): value is NativePlatform =>
  value === "ios" || value === "android";

/** The app's User-Agent first, then the marker cookie the proxy left (its value is the platform). */
export function resolveNativeAppContext({
  userAgent,
  markerCookie,
}: {
  userAgent: string | null | undefined;
  markerCookie: string | null | undefined;
}): NativeAppContext {
  const app = parseLouezAppUserAgent(userAgent);
  if (app) {
    return {
      isNativeApp: true,
      platform: app.platform,
      appVersion: app.appVersion,
      protocolVersion: app.protocolVersion,
    };
  }
  if (isNativePlatform(markerCookie)) {
    return { isNativeApp: true, platform: markerCookie, appVersion: null, protocolVersion: null };
  }
  return BROWSER_CONTEXT;
}

function readCookie(cookieHeader: string | null | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const [key, ...value] = part.trim().split("=");
    if (key === name) return value.join("=");
  }
  return null;
}

/** The context of raw request headers (route handlers, server actions). */
export function nativeAppContextFromHeaders(headers: Headers): NativeAppContext {
  return resolveNativeAppContext({
    userAgent: headers.get("user-agent"),
    markerCookie: readCookie(headers.get("cookie"), LOUEZ_NATIVE_COOKIE),
  });
}

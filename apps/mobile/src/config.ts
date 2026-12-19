/**
 * What this build talks to, read once from the app config (app.config.ts
 * resolves and checks it at build time; it is checked again here).
 */
import Constants from "expo-constants";
import { Platform } from "react-native";

import {
  LOUEZ_NATIVE_PROTOCOL_VERSION,
  type NativePlatform,
  formatLouezAppUserAgent,
} from "./bridge/protocol";
import { parseUrl } from "./url";

const extra: Record<string, unknown> = Constants.expoConfig?.extra ?? {};

function readOrigin(raw: unknown): string {
  const parsed = typeof raw === "string" ? parseUrl(raw) : null;
  if (!parsed || !parsed.host || parsed.path !== "/" || parsed.rest) {
    throw new Error("The app config has no valid backendOrigin");
  }
  // Plain http only for a development build against a local server.
  if (parsed.scheme !== "https" && !(__DEV__ && parsed.scheme === "http")) {
    throw new Error("backendOrigin must use https");
  }
  return parsed.origin;
}

/** The dashboard's origin, the only one the bridge trusts: `https://app.louez.io`. */
export const BACKEND_ORIGIN = readOrigin(extra.backendOrigin);

/** Set only when a development build talks to a local http server. */
export const DEV_HTTP_ORIGIN: string | undefined = BACKEND_ORIGIN.startsWith("http://")
  ? BACKEND_ORIGIN
  : undefined;

export const APP_VERSION = Constants.expoConfig?.version ?? "0.0.0";

export const PLATFORM: NativePlatform = Platform.OS === "android" ? "android" : "ios";

/** Appended to the WebView's User-Agent: the web knows it runs in the app from it. */
export const USER_AGENT_SUFFIX = formatLouezAppUserAgent({
  platform: PLATFORM,
  appVersion: APP_VERSION,
  protocolVersion: LOUEZ_NATIVE_PROTOCOL_VERSION,
});

/** Safari / Chrome may inspect the WebViews (development and opt-in internal builds). */
export const WEBVIEW_DEBUGGING = __DEV__ || extra.webViewDebugging === true;

/** EAS project id, needed for Expo push tokens (absent in local builds). */
export const EAS_PROJECT_ID: string | null = (() => {
  const eas = extra.eas;
  if (!eas || typeof eas !== "object" || !("projectId" in eas)) return null;
  return typeof eas.projectId === "string" && eas.projectId ? eas.projectId : null;
})();

/** Absolute URL of a dashboard page (`/dashboard…`). */
export const urlFor = (path: string): string => `${BACKEND_ORIGIN}${path}`;

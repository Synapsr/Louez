"use client";

import { useContext } from "react";

import { NativeAppContextValue } from "@/components/native/native-app-provider";
import { nativeProtocolVersion, supportsNativeRequest } from "@/lib/native/bridge";
import type { NativeRequestType } from "@/lib/native/protocol";

/**
 * `{ isNativeApp, platform, appVersion, protocolVersion, supports }` for the
 * current page. The first four come from the server (stable across renders);
 * `supports` asks the injected bridge at call time, so call it from handlers
 * and effects, never to choose what the first render shows.
 */
export function useNativeApp() {
  const context = useContext(NativeAppContextValue);
  return {
    ...context,
    supports: (type: NativeRequestType) => context.isNativeApp && supportsNativeRequest(type),
    /** The app's protocol as the bridge announces it (handlers and effects only). */
    liveProtocolVersion: () => (context.isNativeApp ? nativeProtocolVersion() : null),
  };
}

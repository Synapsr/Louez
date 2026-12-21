"use client";

import { useSyncExternalStore } from "react";

import { getNativeSession, subscribeNativeSession } from "@/lib/native/session-store";
import type { NativeSessionSummary } from "@/lib/native/session-summary";

const serverSnapshot = () => null;

/** The newest session the page said (lib/native/session-store.ts); null before any, and outside the app. */
export function useNativeSession(): NativeSessionSummary | null {
  return useSyncExternalStore(subscribeNativeSession, getNativeSession, serverSnapshot);
}

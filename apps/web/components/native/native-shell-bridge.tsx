"use client";

import { usePathname } from "next/navigation";

import { isNativeAppPagePath } from "@/lib/native/app-pages";
import type { NativeSessionSummary } from "@/lib/native/session-summary";

import { NativePageBridge } from "./native-page-bridge";

interface NativeShellBridgeProps {
  /** Null when the root layout could not read it (lib/native/session-summary.server.ts). */
  session: NativeSessionSummary | null;
  /** Translated by the root layout, which has no translation provider of its own. */
  labels: { fileFailed: string };
}

/**
 * Mounted by the root layout in app mode only. The bridge runs on the app's
 * own pages (lib/native/app-pages.ts) and goes away on any other page the
 * WebView reaches, a storefront of the dashboard host included, even after a
 * client-side navigation that keeps the root layout.
 */
export const NativeShellBridge = ({ session, labels }: NativeShellBridgeProps) =>
  isNativeAppPagePath(usePathname()) ? (
    <NativePageBridge session={session} labels={labels} />
  ) : null;

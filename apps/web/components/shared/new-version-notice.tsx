"use client";

import { useEffect, useRef } from "react";

import { useTranslations } from "next-intl";

import { toastManager } from "@louez/ui";

import {
  LOADED_APP_VERSION,
  onStaleBuild,
  reportIfStaleBuild,
} from "@/lib/app-version/stale-build";

const TOAST_ID = "louez-new-version";
const CHECK_EVERY_MS = 5 * 60 * 1000;
const RECHECK_AFTER_MS = 60 * 1000;

export type NewVersionNoticeState = "available" | "stale";
/** The back office names Louez; a store's customers only know the store. */
export type NewVersionNoticeAudience = "dashboard" | "storefront";

interface NewVersionNoticeProps {
  audience: NewVersionNoticeAudience;
}

/** The notice itself, also shown by the design-system board. */
export function showNewVersionToast(
  state: NewVersionNoticeState,
  audience: NewVersionNoticeAudience,
  t: ReturnType<typeof useTranslations<"common.newVersion">>,
): void {
  const storefront = audience === "storefront";
  toastManager.add({
    id: TOAST_ID,
    type: state === "stale" ? "warning" : "info",
    priority: state === "stale" ? "high" : "low",
    timeout: 0,
    title:
      state === "stale"
        ? t(storefront ? "storefrontStaleTitle" : "staleTitle")
        : t(storefront ? "storefrontAvailableTitle" : "availableTitle"),
    description: t(state === "stale" ? "staleDescription" : "availableDescription"),
    actionProps: { children: t("reload"), onClick: () => window.location.reload() },
    data: { actionBelow: true },
  });
}

/**
 * Tells an open tab that Louez was redeployed, with a reload. Before it fails:
 * the server's version, checked when the tab comes back and every few minutes,
 * differs from the one it loaded; the user reloads when done. Once it failed:
 * the server refused a server action of the old build, or a chunk did not load
 * and the versions differ (lib/app-version), so the last action was not saved
 * and the notice says so.
 */
export function NewVersionNotice({ audience }: NewVersionNoticeProps) {
  const t = useTranslations("common.newVersion");
  const shown = useRef<NewVersionNoticeState | null>(null);

  useEffect(() => {
    const show = (state: NewVersionNoticeState) => {
      // Dismissed, the offer stays dismissed; a refused action always says so.
      if (state === "available" && shown.current) return;
      shown.current = state;
      showNewVersionToast(state, audience, t);
    };

    // The server's version differs from the tab's: null when unknown (offline,
    // mid-deploy, or no version outside an image).
    const serverIsNewer = async (): Promise<boolean | null> => {
      if (!LOADED_APP_VERSION) return null;
      try {
        const response = await fetch("/api/version", { cache: "no-store" });
        if (!response.ok) return null;
        const { version } = (await response.json()) as { version?: unknown };
        return typeof version === "string" && version !== "" && version !== LOADED_APP_VERSION;
      } catch {
        return null;
      }
    };

    const unsubscribe = onStaleBuild((signal) => {
      if (signal === "refused") return show("stale");
      // A chunk that did not load may be the network's: only a newer server says.
      void serverIsNewer().then((newer) => {
        if (newer) show("stale");
      });
    });

    // Calls made outside React Query (lib/orpc/provider.tsx catches those inside).
    const onRejection = (event: PromiseRejectionEvent) => void reportIfStaleBuild(event.reason);
    const onError = (event: ErrorEvent) => void reportIfStaleBuild(event.error ?? event.message);
    window.addEventListener("unhandledrejection", onRejection);
    window.addEventListener("error", onError);

    let lastCheck = Date.now();
    const check = async () => {
      if (!LOADED_APP_VERSION || document.visibilityState !== "visible") return;
      if (Date.now() - lastCheck < RECHECK_AFTER_MS) return;
      lastCheck = Date.now();
      if (await serverIsNewer()) show("available");
    };
    const onVisible = () => void check();
    const interval = LOADED_APP_VERSION ? window.setInterval(onVisible, CHECK_EVERY_MS) : undefined;
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    window.addEventListener("online", onVisible);

    return () => {
      unsubscribe();
      window.removeEventListener("unhandledrejection", onRejection);
      window.removeEventListener("error", onError);
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
      window.removeEventListener("online", onVisible);
    };
  }, [audience, t]);

  return null;
}

"use client";

import { useCallback } from "react";

import { useTranslations } from "next-intl";

import { toastManager } from "@louez/ui";

import { type AuthSessionOutcome, startAuthSession } from "@/lib/native/capabilities";

/**
 * Starts a flow that leaves the dashboard and comes back (Stripe Connect),
 * `startAuthSession`. When the Louez app could not run it, an error says so
 * with a retry (a new tap), rather than a flow whose way back would be lost.
 */
export function useAuthSession(): (url: string) => Promise<AuthSessionOutcome> {
  const tErrors = useTranslations("errors");
  return useCallback(
    async function start(url: string): Promise<AuthSessionOutcome> {
      const outcome = await startAuthSession(url);
      if (outcome === "failed") {
        toastManager.add({
          type: "error",
          title: tErrors("generic"),
          actionProps: { children: tErrors("tryAgain"), onClick: () => void start(url) },
        });
      }
      return outcome;
    },
    [tErrors],
  );
}

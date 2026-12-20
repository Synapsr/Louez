"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";

import { toastManager } from "@louez/ui";

import { startStripeAccountMigration } from "@/app/(dashboard)/dashboard/settings/payments/actions";
import { useStore } from "@/contexts/store-context";
import type { StripeAccountMigrationSurface } from "@/lib/product-analytics/analytics-events";
import { useAuthSession } from "@/hooks/use-auth-session";

/**
 * Starts, or resumes, the move to its own Stripe account of the store the page shows,
 * from `surface`, and sends the browser to Stripe's onboarding. A refusal, another store
 * opened since in another tab included, is told in a toast.
 */
export const useStartStripeAccountMigration = (surface: StripeAccountMigrationSurface) => {
  const tErrors = useTranslations("errors");
  const { storeId } = useStore();
  const startAuthSession = useAuthSession();
  const [isPending, setIsPending] = useState(false);

  const start = async () => {
    setIsPending(true);
    try {
      const result = await startStripeAccountMigration({ storeId, surface });
      if (result.url) {
        // Pending until the browser has left for Stripe; the Louez app runs it
        // in a browser session and opens the return page itself.
        const outcome = await startAuthSession(result.url);
        if (outcome === "cancelled" || outcome === "failed") setIsPending(false);
        return;
      }
      toastManager.add({
        title: tErrors((result.error ?? "errors.generic").replace("errors.", "")),
        type: "error",
      });
    } catch {
      toastManager.add({ title: tErrors("generic"), type: "error" });
    }
    setIsPending(false);
  };

  return { start, isPending };
};

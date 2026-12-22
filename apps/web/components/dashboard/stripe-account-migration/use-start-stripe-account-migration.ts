"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import type { StripeAccountMigrationSurface } from "@louez/api/contracts/stripe-account";
import { toastManager } from "@louez/ui";

import { useStore } from "@/contexts/store-context";
import { useAuthSession } from "@/hooks/use-auth-session";
import { apiErrorText } from "@/lib/orpc/errors";
import { stripeAccountMutations } from "@/lib/queries/stripe-account.queries";

/**
 * Starts, or resumes, the move to its own Stripe account of the store the page shows,
 * from `surface`, and sends the browser to Stripe's onboarding. A refusal, another store
 * opened since in another tab included, is told in a toast.
 */
export const useStartStripeAccountMigration = (surface: StripeAccountMigrationSurface) => {
  const tErrors = useTranslations("errors");
  const { storeId } = useStore();
  const startAuthSession = useAuthSession();
  const router = useRouter();
  const { mutateAsync } = useMutation(stripeAccountMutations.openMigration());
  const [isPending, setIsPending] = useState(false);

  const start = async () => {
    setIsPending(true);
    try {
      const { url } = await mutateAsync({ storeId, surface });
      // Pending until the browser has left for Stripe; the Louez app runs it
      // in a browser session and opens the return page itself.
      const outcome = await startAuthSession(url);
      if (outcome === "cancelled" || outcome === "failed") {
        // Still here, with an onboarding under way to resume.
        router.refresh();
        setIsPending(false);
      }
    } catch (error) {
      toastManager.add({
        title: apiErrorText(error, tErrors, "stripe.onboardingFailed"),
        type: "error",
      });
      setIsPending(false);
    }
  };

  return { start, isPending };
};

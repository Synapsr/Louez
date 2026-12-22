"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";

import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import { toastManager } from "@louez/ui";

import { useAuthSession } from "@/hooks/use-auth-session";
import { apiErrorText } from "@/lib/orpc/errors";
import { stripeAccountMutations } from "@/lib/queries/stripe-account.queries";

/**
 * Starts, or resumes, the Stripe form from the home: the server hands back
 * Stripe's URL and the browser goes there. Errors land in a toast.
 */
export const useStartStripeOnboarding = () => {
  const tErrors = useTranslations("errors");
  const startAuthSession = useAuthSession();
  const router = useRouter();
  const { mutateAsync } = useMutation(stripeAccountMutations.openOnboarding());
  const [isPending, setIsPending] = useState(false);

  const start = async () => {
    setIsPending(true);
    try {
      const { url } = await mutateAsync({});
      // The Louez app runs Stripe in a browser session; a browser simply goes there.
      const outcome = await startAuthSession(url);
      // Still here: the page shows the setup left midway.
      if (outcome === "cancelled" || outcome === "failed") router.refresh();
    } catch (error) {
      toastManager.add({
        title: apiErrorText(error, tErrors, "stripe.onboardingFailed"),
        type: "error",
      });
    } finally {
      setIsPending(false);
    }
  };

  return { start, isPending };
};

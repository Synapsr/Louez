"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";

import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { usePostHog } from "posthog-js/react";

import { toastManager } from "@louez/ui";

import { apiErrorText } from "@/lib/orpc/errors";
import { orpc } from "@/lib/orpc/react";
import {
  onboardingAnalyticsBaseProperties,
  productAnalyticsEvents,
} from "@/lib/product-analytics/analytics-events";
import { stripeAccountMutations } from "@/lib/queries/stripe-account.queries";

import { useOnboardingErrorToast } from "./onboarding-error-toast";
import { getStripeKycReturnPath } from "./steps";
import { useOnboardingSteps } from "./steps-context";
import { useOnboardingDraft } from "./use-onboarding-draft";
import { requestWelcome } from "@/components/dashboard/welcome-overlay";
import { useAuthSession } from "@/hooks/use-auth-session";

/**
 * Leaves onboarding for the Stripe-hosted KYC flow, from wherever the step
 * offers it: the generic side panel or the reeent variant's primary CTA.
 * Onboarding is completed in `payment` mode first so the Stripe callback lands
 * on a finished dashboard rather than back in the flow.
 */
export const useStripeConnectStart = ({ fromReeent }: { fromReeent: boolean }) => {
  const tErrors = useTranslations("errors");
  const showError = useOnboardingErrorToast();
  const posthog = usePostHog();
  const steps = useOnboardingSteps();
  const startAuthSession = useAuthSession();
  const router = useRouter();
  const [isConnecting, setIsConnecting] = useState(false);

  // A KYC left midway keeps its Connect account: the CTA reads "resume" then.
  const draftQuery = useOnboardingDraft();
  const hasPendingAccount = draftQuery.data?.stripe?.hasPendingAccount ?? false;

  const completeOnboardingMutation = useMutation(
    orpc.dashboard.stores.completeOnboarding.mutationOptions(),
  );

  const openOnboardingMutation = useMutation(stripeAccountMutations.openOnboarding());

  // When the source step is still due, the Stripe KYC detour
  // must come back to it instead of the settings callback screen.
  const stripeReturnPath = getStripeKycReturnPath(steps);

  const startStripeConnect = async () => {
    setIsConnecting(true);
    // Captured before the Stripe redirect so the event has time to flush
    // while onboarding completion and account-link creation run.
    posthog.capture(productAnalyticsEvents.onboardingStripeConnectStarted, {
      ...onboardingAnalyticsBaseProperties,
      is_resume: hasPendingAccount,
      from_reeent: fromReeent,
    });
    try {
      await completeOnboardingMutation.mutateAsync({ reservationMode: "payment" });
      requestWelcome();
    } catch (error) {
      showError(error);
      setIsConnecting(false);
      return;
    }
    try {
      const { url } = await openOnboardingMutation.mutateAsync({
        next: stripeReturnPath ?? undefined,
      });
      // The Louez app runs Stripe in a browser session and opens the return
      // page itself; a browser simply goes there.
      const outcome = await startAuthSession(url);
      if (outcome === "cancelled" || outcome === "failed") {
        router.refresh();
        setIsConnecting(false);
      }
    } catch (error) {
      toastManager.add({
        title: apiErrorText(error, tErrors, "stripe.onboardingFailed"),
        type: "error",
      });
      setIsConnecting(false);
    }
  };

  return { startStripeConnect, isConnecting, hasPendingAccount };
};

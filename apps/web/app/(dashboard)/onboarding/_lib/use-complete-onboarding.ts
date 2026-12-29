"use client";

import { useMutation } from "@tanstack/react-query";

import { requestWelcome } from "@/components/dashboard/welcome-overlay";
import { orpc } from "@/lib/orpc/react";

import { useOnboardingErrorToast } from "./onboarding-error-toast";
import { getNextOnboardingPath } from "./steps";
import { useOnboardingSteps } from "./steps-context";
import { useStepNavigation } from "./use-step-navigation";

/** Ends the payment step: the store goes online with its booking mode, and the flow goes on. */
export const useCompleteOnboarding = () => {
  const showError = useOnboardingErrorToast();
  // The source step when this flow has it.
  const nextPath = getNextOnboardingPath(useOnboardingSteps(), "/onboarding/stripe");
  const { goToNextStep, isNavigating } = useStepNavigation(nextPath);
  const mutation = useMutation(orpc.dashboard.stores.completeOnboarding.mutationOptions());

  const complete = async (reservationMode: "request" | "payment") => {
    try {
      await mutation.mutateAsync({ reservationMode });
      // No toast here: the flow is not over yet, the welcome moment closes it.
      // Signal the welcome animation via sessionStorage (more reliable than URL params)
      requestWelcome();
      goToNextStep();
    } catch (error) {
      showError(error);
    }
  };

  return { complete, isNavigating, isPending: mutation.isPending || isNavigating };
};

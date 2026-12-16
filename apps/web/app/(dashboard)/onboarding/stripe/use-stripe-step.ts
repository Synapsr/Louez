"use client";

import { useEffect } from "react";

import { useStore } from "@tanstack/react-form";
import { useMutation } from "@tanstack/react-query";

import { stripeSetupSchema } from "@louez/validations";

import { orpc } from "@/lib/orpc/react";

import { useAppForm } from "@/hooks/form/form";

import { useOnboardingErrorToast } from "../_lib/onboarding-error-toast";
import { useOnboardingPreview } from "../_lib/preview-context";
import { getNextOnboardingPath } from "../_lib/steps";
import { useOnboardingSteps } from "../_lib/steps-context";
import { useDraftPreview } from "../_lib/use-draft-preview";
import { useStepNavigation } from "../_lib/use-step-navigation";
import { requestWelcome } from "@/components/dashboard/welcome-overlay";

export const useStripeStep = () => {
  const showError = useOnboardingErrorToast();
  const { updatePreview } = useOnboardingPreview();
  // The source step when this flow has it.
  const nextPath = getNextOnboardingPath(useOnboardingSteps(), "/onboarding/stripe");
  const { goToNextStep, isNavigating } = useStepNavigation(nextPath);

  const completeOnboardingMutation = useMutation(
    orpc.dashboard.stores.completeOnboarding.mutationOptions(),
  );

  useDraftPreview();

  const form = useAppForm({
    defaultValues: {
      reservationMode: "payment" as "request" | "payment",
    },
    validators: {
      onSubmit: stripeSetupSchema,
    },
    onSubmit: async ({ value }) => {
      try {
        await completeOnboardingMutation.mutateAsync(value);
        // No toast here: the flow is not over yet, the welcome moment closes it.
        // Signal the welcome animation via sessionStorage (more reliable than URL params)
        requestWelcome();
        goToNextStep();
      } catch (error) {
        showError(error);
      }
    },
  });

  const reservationMode = useStore(form.store, (s) => s.values.reservationMode);

  useEffect(() => {
    updatePreview({ reservationMode });
  }, [reservationMode, updatePreview]);

  return {
    form,
    reservationMode,
    isNavigating,
    isPending: completeOnboardingMutation.isPending || isNavigating,
  };
};

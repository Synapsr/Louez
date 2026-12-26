"use client";

import { useEffect, useState } from "react";

import { useStore } from "@tanstack/react-form";
import { useMutation } from "@tanstack/react-query";

import { paymentStepSchema } from "@louez/validations";

import type { PaymentService } from "@/app/(dashboard)/dashboard/settings/payments/util.payment-processors";
import { useAppForm } from "@/hooks/form/form";
import { orpc } from "@/lib/orpc/react";

import { useOnboardingErrorToast } from "../_lib/onboarding-error-toast";
import { useOnboardingPreview } from "../_lib/preview-context";
import { useCompleteOnboarding } from "../_lib/use-complete-onboarding";
import { useDraftPreview } from "../_lib/use-draft-preview";

interface UsePaymentStepParams {
  /** What can open the store's payments, the one Louez recommends first. */
  services: PaymentService[];
  /** How customers pay the store itself, as it wrote it before. */
  instructions: string;
}

export const usePaymentStep = ({ services, instructions }: UsePaymentStepParams) => {
  const showError = useOnboardingErrorToast();
  const { updatePreview } = useOnboardingPreview();
  const { complete, isNavigating, isPending } = useCompleteOnboarding();
  const [serviceKey, setServiceKey] = useState(services[0]?.key ?? null);
  const service = services.find(({ key }) => key === serviceKey) ?? null;

  const instructionsMutation = useMutation(
    orpc.dashboard.settings.updatePaymentInstructions.mutationOptions(),
  );

  useDraftPreview();

  const form = useAppForm({
    defaultValues: {
      // Nothing takes payments online in the store's country: it can only take requests.
      reservationMode: (services.length > 0 ? "payment" : "request") as "request" | "payment",
      instructions,
    },
    validators: {
      onSubmit: paymentStepSchema,
    },
    onSubmit: async ({ value }) => {
      const text = value.instructions.trim();
      if (value.reservationMode === "request" && text !== instructions) {
        try {
          await instructionsMutation.mutateAsync({ text: text || null });
        } catch (error) {
          showError(error);
          return;
        }
      }
      await complete(value.reservationMode);
    },
  });

  const reservationMode = useStore(form.store, (s) => s.values.reservationMode);

  useEffect(() => {
    updatePreview({ reservationMode, paymentService: service });
  }, [reservationMode, service, updatePreview]);

  return {
    form,
    reservationMode,
    service,
    chooseService: setServiceKey,
    /** The service takes the store's payments from now: the step is over. */
    finishConnected: () => complete("payment"),
    isNavigating,
    isPending: isPending || instructionsMutation.isPending,
  };
};

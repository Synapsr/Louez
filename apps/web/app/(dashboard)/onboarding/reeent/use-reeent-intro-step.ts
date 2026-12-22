"use client";

import { useCallback, useTransition } from "react";

import { useRouter } from "next/navigation";

import { useMutation } from "@tanstack/react-query";

import { accountMutations } from "@/lib/queries/account.queries";

import { useOnboardingErrorToast } from "../_lib/onboarding-error-toast";
import { useReeentIntro } from "../_lib/reeent-intro-context";

/**
 * Submits the reeent education step: the pro/particulier answer it asks up
 * front travels with the acknowledgment. The answer itself lives in the intro
 * context, since the explanation panel next to the step follows it live.
 */
export const useReeentIntroStep = () => {
  const router = useRouter();
  const showError = useOnboardingErrorToast();
  const { status } = useReeentIntro();
  const { mutateAsync: acknowledge } = useMutation(accountMutations.acknowledgeReeentIntro());
  const [isPending, startTransition] = useTransition();

  const submit = useCallback(() => {
    if (!status) return;

    startTransition(async () => {
      try {
        await acknowledge({ status });
        router.push("/onboarding/profile");
      } catch (error) {
        showError(error);
      }
    });
  }, [acknowledge, router, showError, status]);

  return { submit, isPending };
};

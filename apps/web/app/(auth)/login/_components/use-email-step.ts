"use client";

import { useMemo, useState } from "react";

import { revalidateLogic } from "@tanstack/react-form";
import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { usePostHog } from "posthog-js/react";
import { z } from "zod";

import { authClient } from "@louez/auth/client";

import {
  authenticationAnalyticsBaseProperties,
  productAnalyticsEvents,
} from "@/lib/product-analytics/analytics-events";
import {
  createAuthMutationError,
  getAuthErrorCode,
  getMutationAuthCode,
  hasAuthError,
  resolveAuthErrorMessage,
} from "@/lib/utils/util.auth-error";

import { useAppForm } from "@/hooks/form/form";

import type { AuthMode } from "./util.auth-door";

interface UseEmailStepParams {
  mode: AuthMode;
  onOtpSent: (email: string) => void;
}

export const useEmailStep = ({ mode, onOtpSent }: UseEmailStepParams) => {
  const t = useTranslations("auth");
  const posthog = usePostHog();
  const [rootError, setRootError] = useState<string | null>(null);

  const sendOtpMutation = useMutation({
    mutationFn: async (email: string) => {
      const result = await authClient.emailOtp.sendVerificationOtp({
        email,
        type: "sign-in",
      });

      if (hasAuthError(result)) {
        throw createAuthMutationError(getAuthErrorCode(result.error));
      }
    },
  });

  const emailSchema = useMemo(
    () =>
      z.object({
        email: z.email(t("errors.invalidEmail")),
      }),
    [t],
  );

  const form = useAppForm({
    defaultValues: {
      email: "",
    },
    validationLogic: revalidateLogic({
      mode: "submit",
      modeAfterSubmission: "change",
    }),
    validators: {
      onSubmit: emailSchema,
    },
    onSubmit: async ({ value }) => {
      setRootError(null);
      posthog.capture(productAnalyticsEvents.authMethodSelected, {
        ...authenticationAnalyticsBaseProperties,
        auth_mode: mode,
        method: "email_otp",
      });

      try {
        await sendOtpMutation.mutateAsync(value.email);
        onOtpSent(value.email);
      } catch (error) {
        setRootError(resolveAuthErrorMessage(t, getMutationAuthCode(error)));
      }
    },
  });

  return { form, isPending: sendOtpMutation.isPending, rootError };
};

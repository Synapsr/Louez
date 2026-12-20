"use client";

import { useMemo, useState } from "react";

import { revalidateLogic } from "@tanstack/react-form";
import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { z } from "zod";

import { authClient } from "@louez/auth/client";

import {
  createAuthMutationError,
  getAuthErrorCode,
  getMutationAuthCode,
  hasAuthError,
  resolveAuthErrorMessage,
} from "@/lib/utils/util.auth-error";

import { useAppForm } from "@/hooks/form/form";

import { useCallbackUrl } from "./use-callback-url";
import {
  forgetPendingSignInCode,
  pendingSignInCodeStorage,
  rememberPendingSignInCode,
} from "./util.pending-sign-in-code";

/**
 * What a valid code does. Signing in consumes it on the spot; a password
 * reset only checks it here and hands it over — better-auth consumes it
 * together with the new password, on the next screen.
 */
export type OtpStepFlow =
  | { purpose: "sign-in" }
  | { purpose: "forget-password"; onVerified: (otp: string) => void };

interface UseOtpStepParams {
  email: string;
  flow: OtpStepFlow;
}

export const useOtpStep = ({ email, flow }: UseOtpStepParams) => {
  const t = useTranslations("auth");
  const callbackUrl = useCallbackUrl();
  const [rootError, setRootError] = useState<string | null>(null);

  const verifyOtpMutation = useMutation({
    mutationFn: async (otp: string) => {
      const result =
        flow.purpose === "sign-in"
          ? await authClient.signIn.emailOtp({ email, otp })
          : await authClient.emailOtp.checkVerificationOtp({
              email,
              otp,
              type: "forget-password",
            });

      if (result.error) {
        throw createAuthMutationError(getAuthErrorCode(result.error));
      }
    },
  });

  // An expired code, or one tried too many times: a new one to the same address.
  const newCodeMutation = useMutation({
    mutationFn: async () => {
      const result =
        flow.purpose === "sign-in"
          ? await authClient.emailOtp.sendVerificationOtp({ email, type: "sign-in" })
          : await authClient.emailOtp.requestPasswordReset({ email });

      if (hasAuthError(result)) {
        throw createAuthMutationError(getAuthErrorCode(result.error));
      }
    },
  });

  const otpSchema = useMemo(
    () =>
      z.object({
        otp: z.string().length(6, t("errors.default")),
      }),
    [t],
  );

  const form = useAppForm({
    defaultValues: {
      otp: "",
    },
    validationLogic: revalidateLogic({
      mode: "submit",
      modeAfterSubmission: "change",
    }),
    validators: {
      onSubmit: otpSchema,
    },
    onSubmit: async ({ value }) => {
      setRootError(null);

      try {
        await verifyOtpMutation.mutateAsync(value.otp);
      } catch (error) {
        setRootError(resolveAuthErrorMessage(t, getMutationAuthCode(error)));
        return;
      }

      if (flow.purpose === "forget-password") {
        flow.onVerified(value.otp);
        return;
      }
      forgetPendingSignInCode(pendingSignInCodeStorage());
      window.location.href = callbackUrl;
    },
  });

  const requestNewCode = async () => {
    setRootError(null);

    try {
      await newCodeMutation.mutateAsync();
    } catch (error) {
      setRootError(resolveAuthErrorMessage(t, getMutationAuthCode(error)));
      return;
    }

    if (flow.purpose === "sign-in") {
      rememberPendingSignInCode(pendingSignInCodeStorage(), email);
    }
    form.reset();
  };

  return {
    form,
    isPending: verifyOtpMutation.isPending || newCodeMutation.isPending,
    isRequestingNewCode: newCodeMutation.isPending,
    requestNewCode,
    rootError,
  };
};

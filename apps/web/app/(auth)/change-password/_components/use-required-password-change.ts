"use client";

import { useMemo, useState } from "react";

import { revalidateLogic } from "@tanstack/react-form";
import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { z } from "zod";

import { authClient } from "@louez/auth/client";
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "@louez/auth/password-policy";

import {
  createAuthMutationError,
  getAuthErrorCode,
  getMutationAuthCode,
  resolveAuthErrorMessage,
} from "@/lib/utils/util.auth-error";

import { useAppForm } from "@/hooks/form/form";
import { forgetNativePushDevice } from "@/lib/native/sign-out";

interface UseRequiredPasswordChangeParams {
  /** A path of this app to open once the password is changed; the dashboard when null. */
  returnTo: string | null;
}

interface RequiredPasswordChangeValues {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}

export const useRequiredPasswordChange = ({ returnTo }: UseRequiredPasswordChangeParams) => {
  const t = useTranslations("auth");
  const [rootError, setRootError] = useState<string | null>(null);

  const changeMutation = useMutation({
    mutationFn: async ({ currentPassword, newPassword }: RequiredPasswordChangeValues) => {
      // The server forces `revokeOtherSessions` whatever is sent.
      const result = await authClient.changePassword({
        currentPassword,
        newPassword,
        revokeOtherSessions: true,
      });
      if (result.error) {
        throw createAuthMutationError(getAuthErrorCode(result.error));
      }
      // Read once from the database, so this browser's cached session never
      // still carries the requirement the change just cleared.
      await authClient.getSession({ query: { disableCookieCache: true } });
    },
  });

  const signOutMutation = useMutation({
    mutationFn: async () => {
      await forgetNativePushDevice();
      const result = await authClient.signOut();
      if (result.error) {
        throw createAuthMutationError(getAuthErrorCode(result.error));
      }
    },
    onMutate: () => setRootError(null),
    onSuccess: () => {
      window.location.href = "/login";
    },
    onError: (error) => {
      setRootError(resolveAuthErrorMessage(t, getMutationAuthCode(error)));
    },
  });

  const schema = useMemo(
    () =>
      z
        .object({
          currentPassword: z.string().min(1, t("errors.currentPasswordRequired")),
          newPassword: z
            .string()
            .min(MIN_PASSWORD_LENGTH, t("errors.passwordTooShort"))
            .max(MAX_PASSWORD_LENGTH, t("errors.passwordTooLong")),
          confirmPassword: z.string(),
        })
        .refine((value) => value.newPassword !== value.currentPassword, {
          path: ["newPassword"],
          message: t("errors.passwordMustBeDifferent"),
        })
        .refine((value) => value.confirmPassword === value.newPassword, {
          path: ["confirmPassword"],
          message: t("errors.passwordsDoNotMatch"),
        }),
    [t],
  );

  const form = useAppForm({
    defaultValues: {
      currentPassword: "",
      newPassword: "",
      confirmPassword: "",
    } satisfies RequiredPasswordChangeValues,
    validationLogic: revalidateLogic({
      mode: "submit",
      modeAfterSubmission: "change",
    }),
    validators: { onSubmit: schema },
    onSubmit: async ({ value }) => {
      setRootError(null);
      try {
        await changeMutation.mutateAsync(value);
        window.location.href = returnTo ?? "/dashboard";
      } catch (error) {
        setRootError(resolveAuthErrorMessage(t, getMutationAuthCode(error)));
      }
    },
  });

  return {
    form,
    rootError,
    isPending: changeMutation.isPending || signOutMutation.isPending,
    signOut: () => signOutMutation.mutate(),
  };
};

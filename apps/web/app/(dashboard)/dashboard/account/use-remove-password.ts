"use client";

import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import { toastManager } from "@louez/ui";

import { accountMutations } from "@/lib/queries/account.queries";
import { getPasswordErrorCode, resolveAuthErrorMessage } from "@/lib/utils/util.auth-error";

interface UseRemovePasswordParams {
  onSuccess: () => void;
}

export const useRemovePassword = ({ onSuccess }: UseRemovePasswordParams) => {
  const t = useTranslations("auth");

  return useMutation({
    ...accountMutations.removePassword(),
    onSuccess,
    onError: (error) => {
      toastManager.add({
        title: resolveAuthErrorMessage(t, getPasswordErrorCode(error)),
        type: "error",
      });
    },
  });
};

"use client";

import { useState } from "react";

import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import { authClient } from "@louez/auth/client";

import { accountMutations } from "@/lib/queries/account.queries";
import { endAccountSession } from "@/lib/sign-out/sign-out";
import { getPasswordErrorCode, resolveAuthErrorMessage } from "@/lib/utils/util.auth-error";

export const useRevokePasswordAccess = () => {
  const t = useTranslations("auth");
  const [error, setError] = useState<string | null>(null);

  const { mutateAsync: revokeAccess } = useMutation(accountMutations.revokePasswordAccess());

  const mutation = useMutation({
    mutationFn: async () => {
      // Every session ends, this one too: inside the Louez app the phone stops
      // receiving the account's notifications while it still may ask, and once
      // they have ended this browser forgets the account.
      await endAccountSession(
        () => revokeAccess({}),
        () => true,
      );

      // The sessions are gone from the database; this clears the cookies of
      // this browser, which would otherwise keep a cached session for minutes.
      await authClient.signOut();
    },
    onMutate: () => setError(null),
    onError: (mutationError) => {
      setError(resolveAuthErrorMessage(t, getPasswordErrorCode(mutationError)));
    },
  });

  return {
    revoke: () => mutation.mutate(),
    isPending: mutation.isPending,
    isDone: mutation.isSuccess,
    error,
  };
};

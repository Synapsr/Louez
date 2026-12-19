"use client";

import { useState } from "react";

import { useSearchParams } from "next/navigation";

import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { usePostHog } from "posthog-js/react";

import { authClient } from "@louez/auth/client";

import {
  authenticationAnalyticsBaseProperties,
  productAnalyticsEvents,
} from "@/lib/product-analytics/analytics-events";
import {
  createAuthMutationError,
  getAuthErrorCode,
  getMutationAuthCode,
  resolveAuthErrorMessage,
} from "@/lib/utils/util.auth-error";

import { useCallbackUrl } from "./use-callback-url";
import { type AuthMode, authDoorHref } from "./util.auth-door";

/**
 * « Continuer avec Google », on every entry step of both doors. A failure on Google's side comes
 * back to the same door as `?error=` (errorCallbackURL), shown here with the query intact.
 */
export const useGoogleSignIn = ({ mode }: { mode: AuthMode }) => {
  const t = useTranslations("auth");
  const posthog = usePostHog();
  const callbackUrl = useCallbackUrl();
  const searchParams = useSearchParams();
  const returnedError = searchParams.get("error");
  const [error, setError] = useState<string | null>(() =>
    returnedError ? resolveAuthErrorMessage(t, returnedError) : null,
  );

  const mutation = useMutation({
    mutationFn: async () => {
      const result = await authClient.signIn.social({
        provider: "google",
        callbackURL: callbackUrl,
        errorCallbackURL: authDoorHref(
          mode === "signup" ? "/signup" : "/login",
          new URLSearchParams(searchParams.toString()),
        ),
      });

      if (result.error) {
        throw createAuthMutationError(getAuthErrorCode(result.error));
      }
    },
    onError: (mutationError) => {
      setError(resolveAuthErrorMessage(t, getMutationAuthCode(mutationError)));
    },
  });

  return {
    signIn: () => {
      setError(null);
      posthog.capture(productAnalyticsEvents.authMethodSelected, {
        ...authenticationAnalyticsBaseProperties,
        auth_mode: mode,
        method: "google",
      });
      mutation.mutate();
    },
    isPending: mutation.isPending,
    error,
  };
};

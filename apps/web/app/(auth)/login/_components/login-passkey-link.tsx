"use client";

import { useState } from "react";

import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { usePostHog } from "posthog-js/react";

import { cn } from "@louez/utils";

import { isPasskeyCancellation, passkeyErrorKey } from "@/components/auth/util.passkey-errors";
import {
  authenticationAnalyticsBaseProperties,
  productAnalyticsEvents,
} from "@/lib/product-analytics/analytics-events";
import { passkeyMutations } from "@/lib/queries/passkey.queries";
import { getMutationAuthCode } from "@/lib/utils/util.auth-error";

import { LoginLastUsedBadge } from "./login-last-used-badge";
import { useCallbackUrl } from "./use-callback-url";
import type { AuthMode } from "./util.auth-door";

interface LoginPasskeyLinkProps {
  mode: AuthMode;
  disabled: boolean;
  lastUsed: boolean;
  /** Hands the ceremony over from the e-mail field's autofill. */
  onStart: () => void;
  /** After a failed or cancelled try: the autofill takes the ceremony back. */
  onSettled: () => void;
  /** Restyles the link, as the sign-in opened from reeent does. */
  className?: string;
}

/**
 * « Utiliser une clé d’accès »: the browser's modal ceremony, for phones, a passkey on another
 * device (QR code), and whoever never focuses the e-mail field.
 */
export const LoginPasskeyLink = ({
  mode,
  disabled,
  lastUsed,
  onStart,
  onSettled,
  className,
}: LoginPasskeyLinkProps) => {
  const t = useTranslations("auth.passkey");
  const posthog = usePostHog();
  const callbackUrl = useCallbackUrl();
  const [errorKey, setErrorKey] = useState<ReturnType<typeof passkeyErrorKey> | null>(null);
  const mutation = useMutation({
    ...passkeyMutations.signIn(),
    onSuccess: () => {
      window.location.assign(callbackUrl);
    },
    onError: (error) => {
      // Closing the browser's sheet is a choice, not an error.
      if (!isPasskeyCancellation(getMutationAuthCode(error))) setErrorKey(passkeyErrorKey(error));
      onSettled();
    },
  });

  return (
    <>
      <button
        type="button"
        className={cn(
          "text-muted-foreground hover:text-primary inline-flex items-center gap-s underline underline-offset-4 disabled:opacity-64",
          className,
        )}
        disabled={disabled || mutation.isPending}
        onClick={() => {
          setErrorKey(null);
          onStart();
          posthog.capture(productAnalyticsEvents.authMethodSelected, {
            ...authenticationAnalyticsBaseProperties,
            auth_mode: mode,
            method: "passkey_link",
          });
          mutation.mutate();
        }}
      >
        {t(mutation.isPending ? "login.waiting" : "login.continue")}
        {lastUsed && <LoginLastUsedBadge />}
      </button>
      {errorKey && (
        <p
          // Its own line under the links (login-other-methods.tsx), as wide as the row.
          className="text-destructive order-last w-full basis-full text-pretty text-center text-body-m"
          role="alert"
        >
          {t(errorKey)}
        </p>
      )}
    </>
  );
};

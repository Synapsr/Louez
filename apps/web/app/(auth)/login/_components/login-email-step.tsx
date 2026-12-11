"use client";

import { useEffect } from "react";

import { useTranslations } from "next-intl";

import { cn } from "@louez/utils";

import { reeentRichTags } from "@/components/shared/reeent-wordmark";
import { REEENT_SIGNUP_ORIGIN, type SignupOrigin } from "@/lib/utils/signup-origin";

import { LoginErrorAlert } from "./login-error-alert";
import { LoginGoogleButton } from "./login-google-button";
import { LoginLastUsedBadge } from "./login-last-used-badge";
import { LoginOtherMethods } from "./login-other-methods";
import { LoginPasskeyLink } from "./login-passkey-link";
import { LoginSwitchLink } from "./login-switch-link";
import type { SignInMethods } from "./sign-in-methods";
import { useEmailStep } from "./use-email-step";
import { useGoogleSignIn } from "./use-google-sign-in";
import { usePasskeyAutofill } from "./use-passkey-autofill";
import { usePasskeyReady } from "./use-passkey-ready";
import type { AuthMode } from "./util.auth-door";
import type { LastSignInMethod } from "./util.last-sign-in-method";

interface LoginEmailStepProps {
  mode: AuthMode;
  methods: SignInMethods;
  /** This browser's last sign-in method (read on the server): its control wears a badge on /login. */
  lastMethod: LastSignInMethod | null;
  /** AUTH_URL's origin: passkeys are offered there only. */
  passkeyOrigin: string | null;
  /** Co-brands the entry screen for visitors sent here by another surface. */
  signupOrigin: SignupOrigin | null;
  onOtpSent: (email: string) => void;
  /** Present when password sign-in is also available on this instance. */
  onUsePassword?: () => void;
}

export const LoginEmailStep = ({
  mode,
  methods,
  lastMethod,
  passkeyOrigin,
  signupOrigin,
  onOtpSent,
  onUsePassword,
}: LoginEmailStepProps) => {
  const t = useTranslations("auth");
  const badgeMethod = mode === "login" ? lastMethod : null;
  const passkeyReady = usePasskeyReady(passkeyOrigin);
  // On /signup only a browser that has signed in before spends a passkey challenge.
  const autofillEnabled = passkeyReady && (mode === "login" || lastMethod !== null);
  const autofill = usePasskeyAutofill({ enabled: autofillEnabled, mode });
  const google = useGoogleSignIn({ mode });
  const step = useEmailStep({ mode, onOtpSent });
  const { form } = step;
  const isPending = step.isPending || google.isPending;

  // With a mouse, the field takes the focus so the browser can offer its passkeys at once; a
  // phone keeps its keyboard down.
  useEffect(() => {
    if (window.matchMedia("(pointer: fine)").matches) {
      document.getElementById("email")?.focus({ preventScroll: true });
    }
  }, []);

  // Loueurs sent here by reeent need the relationship spelled out before they
  // sign up: reeent is the storefront, Louez is where rentals are run (ADR 010).
  const isFromReeent = signupOrigin === REEENT_SIGNUP_ORIGIN;

  return (
    <div className="space-y-xxl">
      <div className="space-y-m text-center">
        <h1 className="text-body-xxl font-heavy">
          {isFromReeent
            ? t.rich("reeentLoginTitle", reeentRichTags)
            : t(mode === "signup" ? "signupTitle" : "loginTitle")}
        </h1>
        <p
          className={cn(
            "text-muted-foreground mx-auto text-body-m",
            isFromReeent ? "max-w-md text-balance" : "max-w-sm",
          )}
        >
          {isFromReeent
            ? t("reeentLoginDescription")
            : t(mode === "signup" ? "signupDescription" : "loginDescription")}
        </p>
      </div>
      <div className="space-y-xxl">
        <form.AppForm>
          <form.Form className="space-y-m" formName="auth.login.email">
            <form.AppField name="email">
              {(field) => (
                <field.Input
                  label={t("email")}
                  labelAside={badgeMethod === "emailOtp" ? <LoginLastUsedBadge /> : undefined}
                  type="email"
                  // `webauthn` last: the browser offers this site's passkeys in the field. Only
                  // while this step runs the autofill, so a ceremony left over from another
                  // door (/login, then « Créer ma boutique ») has no field to surface in.
                  autoComplete={autofillEnabled ? "username webauthn" : "email"}
                  inputMode="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder={t("emailPlaceholder")}
                  className="*:h-11.5"
                />
              )}
            </form.AppField>

            {/* The back office's XL button is 44 px: here it takes the 48 px of the field and the
                Google button beside it. */}
            <form.SubscribeButton
              size="xl"
              className="w-full in-[.theme-lagon]:h-12"
              disabled={isPending}
            >
              {t("sendCode")}
            </form.SubscribeButton>
          </form.Form>
        </form.AppForm>

        {methods.google && (
          <LoginGoogleButton
            onClick={google.signIn}
            disabled={isPending}
            lastUsed={badgeMethod === "google"}
          />
        )}

        {mode === "login" && (passkeyReady || onUsePassword) && (
          <LoginOtherMethods
            start={
              passkeyReady && (
                <LoginPasskeyLink
                  mode={mode}
                  disabled={isPending}
                  lastUsed={badgeMethod === "passkey"}
                  onStart={autofill.pause}
                  onSettled={autofill.resume}
                />
              )
            }
            end={
              onUsePassword && (
                <button
                  type="button"
                  onClick={onUsePassword}
                  className="text-muted-foreground hover:text-primary inline-flex items-center gap-s underline underline-offset-4"
                >
                  {t("usePassword")}
                  {badgeMethod === "password" && <LoginLastUsedBadge />}
                </button>
              )
            }
          />
        )}

        <LoginErrorAlert message={step.rootError ?? google.error ?? autofill.error} />

        <LoginSwitchLink mode={mode} />
      </div>
    </div>
  );
};

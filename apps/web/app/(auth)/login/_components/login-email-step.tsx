"use client";

import { useEffect } from "react";

import { useTranslations } from "next-intl";

import { ArrowRightIcon } from "@louez/ui/icons";
import { cn } from "@louez/utils";

import { useNativeApp } from "@/hooks/use-native-app";
import { REEENT_SIGNUP_ORIGIN, type SignupOrigin } from "@/lib/utils/signup-origin";

import { EMAIL_STEP_CLASS_NAMES } from "./login-email-step.constants";
import { LoginErrorAlert } from "./login-error-alert";
import { LoginGoogleButton } from "./login-google-button";
import { LoginLastUsedBadge } from "./login-last-used-badge";
import { LoginOtherMethods } from "./login-other-methods";
import { LoginPasskeyLink } from "./login-passkey-link";
import { LoginReeentLogos } from "./login-reeent-logos";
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
  const { isNativeApp } = useNativeApp();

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
  const classNames = EMAIL_STEP_CLASS_NAMES[isFromReeent ? "reeent" : "default"];
  // The app, never signed in, greets rather than welcomes back: it may be
  // someone who just found Louez in a store, so both doors are named. The web
  // keeps its welcome back.
  const firstVisit = isNativeApp && mode === "login" && lastMethod === null;

  return (
    <div className={classNames.root}>
      <div className={classNames.header}>
        <h1 className={classNames.title}>
          {isFromReeent
            ? t.rich("reeentLoginTitle", { logos: () => <LoginReeentLogos /> })
            : t(mode === "signup" ? "signupTitle" : firstVisit ? "welcomeTitle" : "loginTitle")}
        </h1>
        <p className={classNames.description}>
          {isFromReeent
            ? t("reeentLoginDescription")
            : t(
                mode === "signup"
                  ? "signupDescription"
                  : firstVisit
                    ? "welcomeDescription"
                    : "loginDescription",
              )}
        </p>
      </div>
      <div className={classNames.controls}>
        <form.AppForm>
          <form.Form className={classNames.form} formName="auth.login.email">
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
                  className={classNames.input}
                />
              )}
            </form.AppField>

            <form.SubscribeButton size="xl" className={classNames.submit} disabled={isPending}>
              {t("sendCode")}
              {isFromReeent ? <ArrowRightIcon data-slot="icon" className="size-4" /> : null}
            </form.SubscribeButton>
          </form.Form>
        </form.AppForm>

        {methods.google && (
          <LoginGoogleButton
            onClick={google.signIn}
            disabled={isPending}
            lastUsed={badgeMethod === "google"}
            className={classNames.googleButton}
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
                  className={classNames.otherMethodButton}
                />
              )
            }
            end={
              onUsePassword && (
                <button
                  type="button"
                  onClick={onUsePassword}
                  className={cn(
                    // A 44px tap area on a touch screen, without moving the line.
                    "text-muted-foreground hover:text-primary relative inline-flex items-center gap-s underline underline-offset-4 pointer-coarse:after:absolute pointer-coarse:after:-inset-x-2 pointer-coarse:after:-inset-y-3",
                    classNames.otherMethodButton,
                  )}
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

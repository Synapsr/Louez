"use client";

import { useTranslations } from "next-intl";

import { cn } from "@louez/utils";

import { useNativeApp } from "@/hooks/use-native-app";
import { REEENT_SIGNUP_ORIGIN, type SignupOrigin } from "@/lib/utils/signup-origin";

import { LoginErrorAlert } from "./login-error-alert";
import { LoginGoogleButton } from "./login-google-button";
import { LoginLastUsedBadge } from "./login-last-used-badge";
import { LoginOtherMethods } from "./login-other-methods";
import { LoginPasskeyLink } from "./login-passkey-link";
import { LoginReeentLogos } from "./login-reeent-logos";
import { LoginSwitchLink } from "./login-switch-link";
import type { SignInMethods } from "./sign-in-methods";
import { useGoogleSignIn } from "./use-google-sign-in";
import { usePasskeyAutofill } from "./use-passkey-autofill";
import { usePasskeyReady } from "./use-passkey-ready";
import { type PasswordMode, usePasswordStep } from "./use-password-step";
import type { AuthMode } from "./util.auth-door";
import type { LastSignInMethod } from "./util.last-sign-in-method";

interface LoginPasswordStepProps {
  mode: AuthMode;
  /**
   * `signUp` on /signup of a standalone instance only: on the platform an account is created by
   * e-mail code or Google, and a password is only ever added to it afterwards.
   */
  passwordMode: PasswordMode;
  methods: SignInMethods;
  lastMethod: LastSignInMethod | null;
  passkeyOrigin: string | null;
  signupOrigin: SignupOrigin | null;
  onForgotPassword: () => void;
  onUseEmailCode?: () => void;
}

export const LoginPasswordStep = ({
  mode,
  passwordMode,
  methods,
  lastMethod,
  passkeyOrigin,
  signupOrigin,
  onForgotPassword,
  onUseEmailCode,
}: LoginPasswordStepProps) => {
  const t = useTranslations("auth");
  const signIn = passwordMode === "signIn";
  const badgeMethod = mode === "login" ? lastMethod : null;
  const passkeyReady = usePasskeyReady(passkeyOrigin);
  const autofillEnabled = signIn && passkeyReady && (mode === "login" || lastMethod !== null);
  const autofill = usePasskeyAutofill({ enabled: autofillEnabled, mode });
  const google = useGoogleSignIn({ mode });
  const {
    form,
    isPending: passwordPending,
    rootError,
  } = usePasswordStep({
    mode: passwordMode,
    authMode: mode,
  });
  const isPending = passwordPending || google.isPending;
  const { isNativeApp } = useNativeApp();
  const isFromReeent = !signIn && signupOrigin === REEENT_SIGNUP_ORIGIN;
  const showLinks = mode === "login" && signIn && (passkeyReady || onUseEmailCode);

  return (
    <div className="space-y-xxl">
      <div className="space-y-m text-center">
        <h1 className="text-body-xxl font-heavy">
          {isFromReeent
            ? t.rich("reeentLoginTitle", { logos: () => <LoginReeentLogos /> })
            : t(
                !signIn
                  ? "signupTitle"
                  : isNativeApp && mode === "login" && lastMethod === null
                    ? "welcomeTitle"
                    : "loginTitle",
              )}
        </h1>
        <p
          className={cn(
            "text-muted-foreground mx-auto text-body-m",
            isFromReeent ? "max-w-md text-balance" : "max-w-sm",
          )}
        >
          {isFromReeent
            ? t("reeentLoginDescription")
            : t(signIn ? "passwordLoginDescription" : "signupDescription")}
        </p>
      </div>
      <div className="space-y-xxl">
        <form.AppForm>
          {/* The fields keep l between them, the forgotten-password link sits close under its
              field, and the button stands an xxl apart so the link never reads as part of it. */}
          <form.Form className="space-y-xxl" formName="auth.login.password">
            <div className="space-y-l">
              {!signIn && (
                <form.AppField name="name">
                  {(field) => (
                    <field.Input
                      label={t("name")}
                      type="text"
                      autoComplete="name"
                      placeholder={t("namePlaceholder")}
                      className="*:h-11.5"
                    />
                  )}
                </form.AppField>
              )}

              <form.AppField name="email">
                {(field) => (
                  <field.Input
                    label={t("email")}
                    labelAside={badgeMethod === "password" ? <LoginLastUsedBadge /> : undefined}
                    type="email"
                    // `webauthn` last, and only while this step runs the autofill: the browser
                    // offers this site's passkeys in the field.
                    autoComplete={
                      autofillEnabled ? "username webauthn" : signIn ? "username" : "email"
                    }
                    inputMode="email"
                    autoCapitalize="none"
                    spellCheck={false}
                    placeholder={t("emailPlaceholder")}
                    className="*:h-11.5"
                  />
                )}
              </form.AppField>

              <div className="space-y-m">
                <form.AppField name="password">
                  {(field) => (
                    <field.Password
                      label={t("password")}
                      placeholder={t("passwordPlaceholder")}
                      autoComplete={signIn ? "current-password" : "new-password"}
                      showRules={!signIn}
                      className="h-12"
                    />
                  )}
                </form.AppField>

                {signIn && (
                  <p className="text-right text-body-m">
                    <button
                      type="button"
                      onClick={onForgotPassword}
                      className="text-muted-foreground hover:text-primary underline underline-offset-4"
                    >
                      {t("forgotPassword")}
                    </button>
                  </p>
                )}
              </div>
            </div>

            {/* The back office's XL button is 44 px: here it takes the 48 px of the field and the
                Google button beside it. */}
            <form.SubscribeButton
              size="xl"
              className="w-full in-[.theme-lagon]:h-12"
              disabled={isPending}
            >
              {signIn ? t("login") : t("createAccount")}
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

        {showLinks && (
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
              onUseEmailCode && (
                <button
                  type="button"
                  onClick={onUseEmailCode}
                  className="text-muted-foreground hover:text-primary inline-flex items-center gap-s underline underline-offset-4"
                >
                  {t("useEmailCode")}
                  {badgeMethod === "emailOtp" && <LoginLastUsedBadge />}
                </button>
              )
            }
          />
        )}

        <LoginErrorAlert message={rootError ?? google.error ?? autofill.error} />

        <LoginSwitchLink mode={mode} />
      </div>
    </div>
  );
};

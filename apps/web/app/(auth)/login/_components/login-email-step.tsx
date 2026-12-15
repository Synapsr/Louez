"use client";

import { useTranslations } from "next-intl";

import { Button, Separator } from "@louez/ui";
import { ArrowRightIcon } from "@louez/ui/icons";

import { GoogleIcon } from "@/components/shared/google-icon";
import { REEENT_SIGNUP_ORIGIN, type SignupOrigin } from "@/lib/utils/signup-origin";

import { EMAIL_STEP_CLASS_NAMES } from "./login-email-step.constants";
import { LoginErrorAlert } from "./login-error-alert";
import { LoginPasskeyButton } from "./login-passkey-button";
import { LoginReeentLogos } from "./login-reeent-logos";
import { useEmailStep } from "./use-email-step";

interface LoginEmailStepProps {
  passkeyAvailable?: boolean;
  onOtpSent: (email: string) => void;
  /** Hidden when Google OAuth is not configured on this instance. */
  showGoogle?: boolean;
  /** Present when password sign-in is also available on this instance. */
  onUsePassword?: () => void;
  /** Co-brands the entry screen for visitors sent here by another surface. */
  signupOrigin?: SignupOrigin | null;
}

export const LoginEmailStep = ({
  passkeyAvailable = false,
  onOtpSent,
  showGoogle = true,
  onUsePassword,
  signupOrigin = null,
}: LoginEmailStepProps) => {
  const t = useTranslations("auth");
  const { form, handleGoogleSignIn, isPending, rootError } = useEmailStep({
    onOtpSent,
  });

  // Loueurs sent here by reeent need the relationship spelled out before they
  // sign up: reeent is the storefront, Louez is where rentals are run (ADR 010).
  const isFromReeent = signupOrigin === REEENT_SIGNUP_ORIGIN;
  const classNames = EMAIL_STEP_CLASS_NAMES[isFromReeent ? "reeent" : "default"];

  return (
    <div className={classNames.root}>
      <div className={classNames.header}>
        {isFromReeent ? (
          <h1 className={classNames.title}>
            {t.rich("reeentLoginTitle", { logos: () => <LoginReeentLogos /> })}
          </h1>
        ) : (
          <h2 className={classNames.title}>{t("loginTitle")}</h2>
        )}
        <p className={classNames.description}>
          {isFromReeent ? t("reeentLoginDescription") : t("loginDescription")}
        </p>
      </div>
      <div className={classNames.controls}>
        {passkeyAvailable && (
          <LoginPasskeyButton disabled={isPending} className={classNames.passkeyButton} />
        )}
        {showGoogle && (
          <>
            <Button
              variant="outline"
              className={classNames.googleButton}
              onClick={handleGoogleSignIn}
              disabled={isPending}
            >
              <GoogleIcon className="mr-3 h-5 w-5" />
              {t("continueWithGoogle")}
            </Button>

            <div className="relative">
              <div className="absolute inset-0 flex items-center">
                <Separator className="w-full" />
              </div>
              <div className="relative flex justify-center text-xs uppercase">
                <span className="bg-card text-muted-foreground px-3">{t("or")}</span>
              </div>
            </div>
          </>
        )}

        <form.AppForm>
          <form.Form className={classNames.form} formName="auth.login.email">
            <form.AppField name="email">
              {(field) => (
                <field.Input
                  label={t("email")}
                  type="email"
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

        <LoginErrorAlert message={rootError} />

        {onUsePassword && (
          <p className={classNames.otherMethod}>
            <button type="button" onClick={onUsePassword} className={classNames.otherMethodButton}>
              {t("usePasswordInstead")}
            </button>
          </p>
        )}
      </div>
    </div>
  );
};

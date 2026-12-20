"use client";

import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";

import { LoginErrorAlert } from "./login-error-alert";
import { useNewPasswordStep } from "./use-new-password-step";

interface LoginNewPasswordStepProps {
  email: string;
  otp: string;
  /** Back to the e-mail screen: the way out when the code expired meanwhile. */
  onRequestNewCode: () => void;
}

export const LoginNewPasswordStep = ({
  email,
  otp,
  onRequestNewCode,
}: LoginNewPasswordStepProps) => {
  const t = useTranslations("auth");
  const { form, isPending, rootError } = useNewPasswordStep({ email, otp });

  return (
    <div className="space-y-xxl">
      <div className="space-y-m text-center">
        <h1 className="text-body-xxl font-heavy">{t("newPasswordTitle")}</h1>
        <p className="text-muted-foreground mx-auto max-w-sm text-body-m text-balance">
          {t("newPasswordDescription")}
        </p>
      </div>

      <div className="space-y-xl">
        <div className="space-y-m">
          <form.AppForm>
            <form.Form className="space-y-xl" formName="auth.login.new-password">
              <form.AppField name="password">
                {(field) => (
                  <field.Password
                    label={t("newPassword")}
                    autoComplete="new-password"
                    autoFocus
                    showRules
                    className="h-12"
                  />
                )}
              </form.AppField>

              {/* The back office's XL button is 44 px: here it takes the 48 px of the field
                  above it. */}
              <form.SubscribeButton
                size="xl"
                className="w-full in-[.theme-lagon]:h-12"
                disabled={isPending}
              >
                {t("saveNewPassword")}
              </form.SubscribeButton>
            </form.Form>
          </form.AppForm>

          <Button
            variant="ghost"
            size="xl"
            onClick={onRequestNewCode}
            className="w-full"
            disabled={isPending}
          >
            {t("requestNewCode")}
          </Button>
        </div>

        <LoginErrorAlert message={rootError} />
      </div>
    </div>
  );
};

"use client";

import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";

import { LoginErrorAlert } from "./login-error-alert";
import { useResetRequestStep } from "./use-reset-request-step";

interface LoginResetRequestStepProps {
  /**
   * False on an instance without SMTP (self-host): the code is not e-mailed,
   * it is printed in the server logs, and the screen has to say so.
   */
  emailDelivery: boolean;
  onCodeSent: (email: string) => void;
  onBack: () => void;
}

export const LoginResetRequestStep = ({
  emailDelivery,
  onCodeSent,
  onBack,
}: LoginResetRequestStepProps) => {
  const t = useTranslations("auth");
  const { form, isPending, rootError } = useResetRequestStep({ onCodeSent });

  return (
    <div className="space-y-xxl">
      <div className="space-y-m text-center">
        <h1 className="text-body-xxl font-heavy">{t("forgotPasswordTitle")}</h1>
        <p className="text-muted-foreground mx-auto max-w-sm text-body-m text-balance">
          {emailDelivery ? t("forgotPasswordDescription") : t("forgotPasswordLogsDescription")}
        </p>
      </div>

      <div className="space-y-xl">
        <div className="space-y-m">
          <form.AppForm>
            <form.Form className="space-y-m" formName="auth.login.reset-request">
              <form.AppField name="email">
                {(field) => (
                  <field.Input
                    label={t("email")}
                    type="email"
                    autoComplete="email"
                    placeholder={t("emailPlaceholder")}
                    className="*:h-11.5"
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
                {t("sendCode")}
              </form.SubscribeButton>
            </form.Form>
          </form.AppForm>

          <Button
            variant="ghost"
            size="xl"
            onClick={onBack}
            className="w-full"
            disabled={isPending}
          >
            {t("backToLogin")}
          </Button>
        </div>

        <LoginErrorAlert message={rootError} />
      </div>
    </div>
  );
};

"use client";

import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";

import { LoginErrorAlert } from "../../login/_components/login-error-alert";

import { useRequiredPasswordChange } from "./use-required-password-change";

interface RequiredPasswordChangeFormProps {
  email: string;
  /** A path of this app to open once the password is changed; the dashboard when null. */
  returnTo: string | null;
}

export const RequiredPasswordChangeForm = ({
  email,
  returnTo,
}: RequiredPasswordChangeFormProps) => {
  const t = useTranslations("auth");
  const { form, rootError, isPending, signOut } = useRequiredPasswordChange({ returnTo });

  return (
    <div className="space-y-xxl">
      <div className="space-y-m text-center">
        <h1 className="text-body-xxl font-heavy">{t("passwordChange.title")}</h1>
        <p className="text-muted-foreground mx-auto max-w-sm text-body-m text-balance">
          {t("passwordChange.description")}
        </p>
        <p className="text-muted-foreground text-body-m break-all">
          {t("passwordChange.signedInAs", { email })}
        </p>
      </div>

      <form.AppForm>
        <form.Form className="space-y-xl" formName="auth.change-password">
          <form.AppField name="currentPassword">
            {(field) => (
              <field.Password
                label={t("passwordChange.currentPassword")}
                autoComplete="current-password"
                autoFocus
                className="h-12"
              />
            )}
          </form.AppField>

          <form.AppField name="newPassword">
            {(field) => (
              <field.Password
                label={t("newPassword")}
                autoComplete="new-password"
                showRules
                className="h-12"
              />
            )}
          </form.AppField>

          <form.AppField name="confirmPassword">
            {(field) => (
              <field.Password
                label={t("passwordChange.confirmPassword")}
                autoComplete="new-password"
                className="h-12"
              />
            )}
          </form.AppField>

          <LoginErrorAlert message={rootError} />

          {/* The back office's XL button is 44 px: here it takes the 48 px of the fields. */}
          <form.SubscribeButton
            size="xl"
            className="w-full in-[.theme-lagon]:h-12"
            disabled={isPending}
          >
            {t("passwordChange.submit")}
          </form.SubscribeButton>
        </form.Form>
      </form.AppForm>

      <Button variant="ghost" size="xl" className="w-full" disabled={isPending} onClick={signOut}>
        {t("logout")}
      </Button>
    </div>
  );
};

"use client";

import { AlertCircle } from "lucide-react";
import { useTranslations } from "next-intl";

import { Alert, AlertDescription, Button } from "@louez/ui";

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
    <div className="space-y-6">
      <div className="space-y-2 text-center">
        <h1 className="text-2xl font-semibold">{t("passwordChange.title")}</h1>
        <p className="text-muted-foreground mx-auto max-w-sm text-sm text-balance">
          {t("passwordChange.description")}
        </p>
        <p className="text-muted-foreground text-sm break-all">
          {t("passwordChange.signedInAs", { email })}
        </p>
      </div>

      <form.AppForm>
        <form.Form className="space-y-4" formName="auth.change-password">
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

          {rootError && (
            <Alert variant="error">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>{rootError}</AlertDescription>
            </Alert>
          )}

          <form.SubscribeButton size="xl" className="w-full" disabled={isPending}>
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

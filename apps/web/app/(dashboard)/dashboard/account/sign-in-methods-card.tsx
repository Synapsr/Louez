import type { ReactNode } from "react";

import { format } from "date-fns";
import { getTranslations } from "next-intl/server";

import { Badge } from "@louez/ui";
import { SettingsRow, SettingsSection } from "@/components/dashboard/settings-section";
import { getRequestFormatLocale } from "@/lib/i18n/format-locale.server";

import { ChangePasswordDialog } from "./change-password-dialog";
import { LinkGoogleButton } from "./link-google-button";
import { RemovePasswordDialog } from "./remove-password-dialog";
import { SetPasswordDialog } from "./set-password-dialog";

interface SignInMethodsCardProps {
  email: string;
  /** False without a mail transport (self-host without SMTP): no code can be sent. */
  emailCodeAvailable: boolean;
  /** Null when Google OAuth is not configured on this instance: the row is hidden. */
  google: { linked: boolean } | null;
  /** When the password was set or last changed; null without one. */
  passwordSetAt: Date | null;
  /** False where the password is the only way in (see `canRemovePassword`). */
  canRemovePassword: boolean;
  activeSessionCount: number;
  /** The passkeys' row (PasskeySettings), between the password and the sessions. */
  passkeys?: ReactNode;
}

/** "Sign-in and security" section of the account page: one row per method, real data only. */
export const SignInMethodsCard = async ({
  email,
  emailCodeAvailable,
  google,
  passwordSetAt,
  canRemovePassword,
  activeSessionCount,
  passkeys,
}: SignInMethodsCardProps) => {
  const t = await getTranslations("dashboard.settings.accountSettings");
  const { dateFns: dateLocale } = await getRequestFormatLocale();

  return (
    <SettingsSection title={t("sections.signInSecurity")}>
      <SettingsRow
        layout="inline"
        label={t("signIn.emailCode")}
        description={email}
        control={
          <Badge variant={emailCodeAvailable ? "success" : "expired"}>
            {emailCodeAvailable ? t("signIn.alwaysActive") : t("signIn.unavailable")}
          </Badge>
        }
      />

      {google && (
        <SettingsRow
          layout="inline"
          label={t("signIn.google")}
          description={google.linked ? t("signIn.linked") : t("signIn.notLinked")}
          control={
            google.linked ? <Badge variant="success">{t("active")}</Badge> : <LinkGoogleButton />
          }
        />
      )}

      <SettingsRow
        layout="inline"
        label={t("signIn.password")}
        description={
          passwordSetAt
            ? t("signIn.passwordSetOn", {
                date: format(passwordSetAt, "d MMM yyyy", { locale: dateLocale }),
              })
            : t("signIn.passwordNotSet")
        }
        control={
          passwordSetAt ? (
            <div className="flex flex-wrap justify-end gap-m">
              <ChangePasswordDialog />
              {canRemovePassword && <RemovePasswordDialog />}
            </div>
          ) : (
            <SetPasswordDialog />
          )
        }
      />

      {passkeys}

      <SettingsRow
        layout="inline"
        label={t("activeSessions")}
        description={t("sessionCount", { count: activeSessionCount })}
      />
    </SettingsSection>
  );
};

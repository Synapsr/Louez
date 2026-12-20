import { getTranslations } from "next-intl/server";
import { auth } from "@/lib/auth";
import { db } from "@louez/db";
import { users } from "@louez/db";
import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { format } from "date-fns";

import { Alert, AlertDescription, Badge, Button } from "@louez/ui";
import {
  PageHeader,
  PageHeaderContent,
  PageHeaderDescription,
  PageHeaderTitle,
} from "@louez/ui/components/page-header";
import { canRemovePassword } from "@louez/auth/password";

import { SettingsRow, SettingsSection } from "@/components/dashboard/settings-section";
import { getAccountDeletionPreview } from "@/lib/account-deletion/account-deletion";
import { accountDeletionRepository } from "@/lib/account-deletion/database-repository";
import { getInstanceConfig, isStandaloneMode } from "@/lib/deployment";
import { parseKeyboardShortcutOverrides } from "@/lib/keyboard-shortcuts";

import { AccountDeletionDialog } from "@/components/account/account-deletion-dialog";
import { AccountInfoForm } from "./account-info-form";
import { KeyboardShortcutsSettings } from "./keyboard-shortcuts-settings";
import { getSignInOverview } from "./queries";
import { SignInMethodsCard } from "./sign-in-methods-card";
import { PasskeySettings } from "@/components/auth/passkey-settings";
import { NativeSignOutButton } from "@/components/native/native-sign-out-button";
import { getNativeAppContext } from "@/lib/native/app-context.server";
import { getRequestFormatLocale } from "@/lib/i18n/format-locale.server";

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

export default async function AccountSettingsPage({
  searchParams,
}: {
  // Set by better-auth when Google refuses to link (other e-mail, account
  // already linked elsewhere) and sends the browser back here.
  searchParams: Promise<{ error?: string | string[] }>;
}) {
  const session = await auth();
  if (!session?.user?.id) {
    redirect("/login");
  }

  const user = await db.query.users.findFirst({
    where: eq(users.id, session.user.id),
  });

  if (!user) {
    redirect("/login");
  }

  const t = await getTranslations("dashboard.settings");
  const { dateFns: dateLocale } = await getRequestFormatLocale();
  const [accountDeletionPreview, signInOverview, { error: linkError }] = await Promise.all([
    getAccountDeletionPreview({
      userId: user.id,
      repository: accountDeletionRepository,
    }),
    getSignInOverview(user.id, await headers()),
    searchParams,
  ]);
  const instance = getInstanceConfig();
  const { isNativeApp } = await getNativeAppContext();

  return (
    // One readable column, laid out as the settings (`#settings-content`): flat
    // sections of rows, no cards, no tiles.
    <div id="settings-content" className="mx-auto w-full max-w-3xl space-y-xxl">
      <PageHeader>
        <PageHeaderContent>
          <PageHeaderTitle size="page">{t("accountSettings.title")}</PageHeaderTitle>
          <PageHeaderDescription className="sm:text-body-l">
            {t("accountSettings.description")}
          </PageHeaderDescription>
        </PageHeaderContent>
      </PageHeader>

      {/* Who you are: the editable photo and name, then what the account states. */}
      <SettingsSection title={t("accountSettings.sections.profile")}>
        <div>
          <AccountInfoForm
            initialName={user.name || ""}
            initialImage={user.image}
            avatarSeed={user.id}
          />
        </div>
        <SettingsRow
          layout="inline"
          label={t("accountSettings.email")}
          description={user.email}
          control={
            user.emailVerified ? (
              <Badge variant="success">{t("accountSettings.emailVerified")}</Badge>
            ) : undefined
          }
        />
        <SettingsRow
          layout="inline"
          label={t("accountSettings.memberSince")}
          control={
            <span className="text-muted-foreground text-body-m">
              {format(user.createdAt, "dd MMMM yyyy", { locale: dateLocale })}
            </span>
          }
        />
      </SettingsSection>

      {linkError && (
        <Alert variant="error">
          <AlertDescription>{t("accountSettings.signIn.googleLinkError")}</AlertDescription>
        </Alert>
      )}

      {/* How you sign in, the passkeys among the methods. */}
      <SignInMethodsCard
        email={user.email}
        emailCodeAvailable={instance.emailConfigured}
        // Google refuses to sign in inside an app's web view.
        google={
          instance.googleAuthConfigured && !isNativeApp
            ? { linked: signInOverview.googleLinked }
            : null
        }
        passwordSetAt={signInOverview.passwordSetAt}
        canRemovePassword={canRemovePassword()}
        activeSessionCount={signInOverview.activeSessionCount}
        // Nor does the app's web view run the passkey ceremony.
        passkeys={isNativeApp ? null : <PasskeySettings userId={user.id} email={user.email} />}
      />

      {/* Keyboard shortcuts mean nothing on a phone, in the app. */}
      {!isNativeApp && (
        <SettingsSection title={t("accountSettings.sections.preferences")}>
          <KeyboardShortcutsSettings
            initialShortcuts={parseKeyboardShortcutOverrides(user.keyboardShortcuts)}
          />
        </SettingsSection>
      )}

      {/* Leaving: signing out of this device, or deleting the account, each a real row. */}
      <SettingsSection title={t("accountSettings.sections.account")}>
        <SettingsRow
          layout="inline"
          label={t("accountSettings.signOut")}
          description={t("accountSettings.signOutDescription")}
          control={
            isNativeApp ? (
              <NativeSignOutButton label={t("accountSettings.signOut")} />
            ) : (
              <form action="/api/auth/signout" method="POST">
                <Button variant="outline" type="submit">
                  {t("accountSettings.signOut")}
                </Button>
              </form>
            )
          }
        />
        <SettingsRow
          layout="inline"
          label={t("accountSettings.deleteAccount")}
          description={t("accountSettings.deleteAccountDescription")}
          control={
            <AccountDeletionDialog
              preview={accountDeletionPreview}
              verification={isStandaloneMode() ? "password" : "email"}
            />
          }
        />
      </SettingsSection>
    </div>
  );
}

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
  CalendarIcon,
  LogoutIcon,
  MailIcon,
  UserCircleIcon,
  WarningIcon,
} from "@louez/ui/icons";
import { canRemovePassword } from "@louez/auth/password";

import { DashboardSectionCard } from "@/components/dashboard/shared/dashboard-section-card";
import { getAccountDeletionPreview } from "@/lib/account-deletion/account-deletion";
import { accountDeletionRepository } from "@/lib/account-deletion/database-repository";
import { getInstanceConfig, isStandaloneMode } from "@/lib/deployment";
import { parseKeyboardShortcutOverrides } from "@/lib/keyboard-shortcuts";

import { AccountDeletionDialog } from "./account-deletion-dialog";
import { AccountInfoForm } from "./account-info-form";
import { KeyboardShortcutsSettings } from "./keyboard-shortcuts-settings";
import { getSignInOverview } from "./queries";
import { SignInMethodsCard } from "./sign-in-methods-card";
import { PasskeySettings } from "@/components/auth/passkey-settings";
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

  return (
    // One readable column: a form and a few rows never need the full screen.
    <div className="mx-auto w-full max-w-3xl space-y-6">
      <div className="min-w-0 space-y-1">
        <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
          {t("accountSettings.title")}
        </h1>
        <p className="text-muted-foreground text-sm sm:text-base">
          {t("accountSettings.description")}
        </p>
      </div>

      {/* Who you are: the editable profile, then what the account just states. */}
      <DashboardSectionCard
        title={t("accountSettings.accountInfo")}
        description={t("accountSettings.personalInfo")}
        icon={UserCircleIcon}
      >
        <AccountInfoForm
          initialName={user.name || ""}
          initialImage={user.image}
          avatarSeed={user.id}
        />

        <dl className="bg-muted/50 mt-5 grid gap-4 rounded-xl p-4 sm:grid-cols-2">
          <div className="min-w-0 space-y-1">
            <dt className="text-muted-foreground flex items-center gap-1.5 text-xs font-medium">
              <MailIcon className="size-3.5" aria-hidden />
              {t("accountSettings.email")}
            </dt>
            <dd className="flex min-w-0 flex-wrap items-center gap-2">
              <span className="truncate text-sm font-medium">{user.email}</span>
              {user.emailVerified && (
                <Badge variant="success">{t("accountSettings.emailVerified")}</Badge>
              )}
            </dd>
          </div>

          <div className="min-w-0 space-y-1">
            <dt className="text-muted-foreground flex items-center gap-1.5 text-xs font-medium">
              <CalendarIcon className="size-3.5" aria-hidden />
              {t("accountSettings.memberSince")}
            </dt>
            <dd className="text-sm font-medium">
              {format(user.createdAt, "dd MMMM yyyy", { locale: dateLocale })}
            </dd>
          </div>
        </dl>
      </DashboardSectionCard>

      {/* Security together: how you sign in, then the passkeys that do it faster. */}
      {linkError && (
        <Alert variant="error">
          <AlertDescription>{t("accountSettings.signIn.googleLinkError")}</AlertDescription>
        </Alert>
      )}

      <SignInMethodsCard
        email={user.email}
        emailCodeAvailable={instance.emailConfigured}
        google={instance.googleAuthConfigured ? { linked: signInOverview.googleLinked } : null}
        passwordSetAt={signInOverview.passwordSetAt}
        canRemovePassword={canRemovePassword()}
        activeSessionCount={signInOverview.activeSessionCount}
      />

      <PasskeySettings userId={user.id} email={user.email} />

      <KeyboardShortcutsSettings
        initialShortcuts={parseKeyboardShortcutOverrides(user.keyboardShortcuts)}
      />

      {/* Danger zone: same card as the others, the red is kept for its action. */}
      <DashboardSectionCard
        title={t("accountSettings.dangerZone")}
        description={t("accountSettings.dangerZoneDescription")}
        icon={WarningIcon}
        accent="failed"
      >
        <div className="bg-destructive/5 flex flex-col gap-3 rounded-xl p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-sm font-medium">{t("accountSettings.deleteAccount")}</p>
            <p className="text-muted-foreground text-sm">
              {t("accountSettings.deleteAccountDescription")}
            </p>
          </div>
          <div className="shrink-0">
            <AccountDeletionDialog
              preview={accountDeletionPreview}
              verification={isStandaloneMode() ? "password" : "email"}
            />
          </div>
        </div>
      </DashboardSectionCard>

      {/* Sign out closes the page on its own: a single action needs no card. */}
      <form action="/api/auth/signout" method="POST" className="flex justify-center pt-2 pb-4">
        <Button variant="ghost" type="submit" className="text-muted-foreground">
          <LogoutIcon aria-hidden />
          {t("accountSettings.signOut")}
        </Button>
      </form>
    </div>
  );
}

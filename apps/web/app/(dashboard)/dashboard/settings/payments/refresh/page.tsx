import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { getCurrentStore, hasPermission } from "@/lib/store-context";
import { apiPorts } from "@/lib/api/ports";
import { createOnboardingLink } from "@louez/api/adapters/stripe-connect";
import { logProviderError } from "@louez/api/platform/sanitize-error";
import {
  getStoreStripeMigrationState,
  requireConnectClient,
} from "@louez/api/services/stripe-connect";
import { Card, CardContent, CardHeader, CardTitle } from "@louez/ui";
import { Button } from "@louez/ui";
import { WarningIcon } from "@louez/ui/icons";
import Link from "next/link";

import { DashboardBreadcrumbLabel } from "@/components/dashboard/dashboard-breadcrumbs-context";
import { getStripeAccountAccess } from "@/lib/stripe/account-migration";
import { resolveStripeMigrationRefresh } from "@/lib/stripe/account-migration-core";

import {
  STRIPE_MIGRATION_MODE,
  readStripeMigrationAccount,
  sanitizeStripeNextPath,
  stripeMigrationReturnUrls,
  stripeReturnUrls,
} from "../stripe-return";
import { resolveStripeOnboardingRefresh } from "./util.onboarding-refresh";
import { NativeAuthSessionRelaunch } from "@/components/native/native-auth-session-relaunch";
import { isNativeAppRequest } from "@/lib/native/app-context.server";

const PAYMENTS_PATH = "/dashboard/settings/payments";

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

export default async function StripeRefreshPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; mode?: string; account?: string }>;
}) {
  const store = await getCurrentStore();

  if (!store) {
    redirect("/onboarding");
  }

  const params = await searchParams;
  const canManageSettings = hasPermission(store.role, "manage_settings");

  const t = await getTranslations("dashboard.settings.payments");

  // The onboarding of the store's own account, replacing its active one: a new link for
  // the account the URL names, while the store, which the dashboard opened, still onboards
  // it. Never the active account, which keeps taking payments meanwhile, and never an
  // onboarding given up, replaced, or another store's.
  // Inside the Louez app the new link opens in a browser session, not in the WebView.
  const nativeApp = await isNativeAppRequest();
  if (params.mode === STRIPE_MIGRATION_MODE) {
    const refresh = await resolveStripeMigrationRefresh(
      { storeId: store.id, canManageSettings, accountId: readStripeMigrationAccount(params) },
      {
        readState: (storeId) => getStoreStripeMigrationState({ storeId }),
        createLink: (accountId) =>
          createOnboardingLink(
            requireConnectClient(apiPorts),
            accountId,
            stripeMigrationReturnUrls({ storeId: store.id, accountId }, { nativeApp }),
          ),
        onLinkFailed: (error) => logProviderError("Stripe onboarding link failed", error),
      },
    );
    if (refresh.kind === "none") redirect("/dashboard/settings/payments");
    if (refresh.kind === "link") {
      if (nativeApp)
        return <NativeAuthSessionRelaunch url={refresh.url} cancelPath={PAYMENTS_PATH} />;
      redirect(refresh.url);
    }
  } else {
    if (!canManageSettings) {
      redirect("/dashboard/settings/payments");
    }
    // Preserve the launching flow's return path across link regeneration
    const next = sanitizeStripeNextPath(params.next);

    // If no Stripe account, redirect back
    if (!store.stripeAccountId) {
      redirect(next ?? "/dashboard/settings/payments");
    }

    // A new onboarding link, unless other stores the member does not all manage share the
    // account; otherwise the manual option below.
    const refresh = await resolveStripeOnboardingRefresh(store.stripeAccountId, {
      readAccess: (accountId) => getStripeAccountAccess(store.id, accountId),
      createLink: (accountId) =>
        createOnboardingLink(
          requireConnectClient(apiPorts),
          accountId,
          stripeReturnUrls(next, { nativeApp }),
        ),
    });
    if (refresh.kind === "none") redirect("/dashboard/settings/payments");
    if (refresh.kind === "link") {
      if (nativeApp)
        return <NativeAuthSessionRelaunch url={refresh.url} cancelPath={PAYMENTS_PATH} />;
      redirect(refresh.url);
    }
  }

  // Otherwise show error page
  return (
    <>
      <DashboardBreadcrumbLabel label={t("refresh.title")} />
      <div className="flex min-h-[50vh] items-center justify-center">
        <Card className="w-full max-w-md">
          <CardHeader className="text-center">
            <CardTitle className="flex items-center justify-center gap-m">
              <WarningIcon className="h-5 w-5 shrink-0 text-muted-foreground" />
              {t("refresh.title")}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-xl text-center">
            <p className="text-muted-foreground">{t("refresh.description")}</p>
            <Button render={<Link href="/dashboard/settings/payments" />} className="w-full">
              {t("refresh.backToSettings")}
            </Button>
          </CardContent>
        </Card>
      </div>
    </>
  );
}

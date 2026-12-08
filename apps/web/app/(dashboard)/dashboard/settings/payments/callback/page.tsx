import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { getCurrentStore, hasPermission } from "@/lib/store-context";
import { apiPorts } from "@/lib/api/ports";
import { getAccountStatus } from "@louez/api/adapters/stripe-connect";
import { logProviderError } from "@louez/api/platform/sanitize-error";
import { completeActiveHandoff } from "@louez/api/services/handoffs";
import {
  completeConnectAccountMigration,
  getStoreStripeMigrationState,
  requireConnectClient,
  syncConnectStatus,
} from "@louez/api/services/stripe-connect";
import { Card, CardContent, CardHeader, CardTitle } from "@louez/ui";
import { Button } from "@louez/ui";
import { CheckCircleIcon, WarningIcon } from "@louez/ui/icons";
import Link from "next/link";

import { DashboardBreadcrumbLabel } from "@/components/dashboard/dashboard-breadcrumbs-context";
import { dispatchApiEffects } from "@/lib/api/effects";
import { captureStripeAccountMigrationSwitchFailed } from "@/lib/product-analytics/stripe-account-migration";
import { resolveStripeMigrationReturn } from "@/lib/stripe/account-migration-core";

import {
  STRIPE_MIGRATION_MODE,
  readStripeMigrationAccount,
  sanitizeStripeNextPath,
  stripeMigrationPaths,
} from "../stripe-return";
import { StripeMigrationReturnCard } from "./stripe-migration-return";

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

export default async function StripeCallbackPage({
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

  // Back from the onboarding of the store's own account, which replaces its active one
  // without a pause: the URL names the store, which the dashboard opened, and the account
  // onboarded. Switch to that account once Stripe enables its charges, never touch the
  // active one, and never an onboarding given up, replaced, or another store's.
  if (params.mode === STRIPE_MIGRATION_MODE) {
    const client = apiPorts.stripeConnect?.() ?? null;
    const accountId = readStripeMigrationAccount(params);
    if (!client || !accountId) redirect("/dashboard/settings/payments");
    const outcome = await resolveStripeMigrationReturn(
      { storeId: store.id, canManageSettings, accountId, now: new Date() },
      {
        readState: (storeId) => getStoreStripeMigrationState({ storeId }),
        readStatus: (accountId) => getAccountStatus(client, accountId),
        complete: completeConnectAccountMigration,
        dispatch: dispatchApiEffects,
        onSwitchFailed: (error) => {
          logProviderError("Stripe account switch failed", error);
          return captureStripeAccountMigrationSwitchFailed({ storeId: store.id, error });
        },
        onReadFailed: (error) => logProviderError("Stripe account read failed", error),
      },
    );
    if (outcome.kind === "none") redirect("/dashboard/settings/payments");
    return (
      <StripeMigrationReturnCard
        outcome={outcome}
        resumePath={stripeMigrationPaths({ storeId: store.id, accountId }).refreshPath}
      />
    );
  }

  if (!canManageSettings) {
    redirect("/dashboard/settings/payments");
  }

  // Where the flow that launched the KYC wants the user back (e.g. the
  // onboarding source step). Allowlisted; null for the regular settings flow.
  const next = sanitizeStripeNextPath(params.next);

  const t = await getTranslations("dashboard.settings.payments");

  // If no Stripe account, redirect back
  if (!store.stripeAccountId) {
    redirect(next ? "/onboarding/stripe" : "/dashboard/settings/payments");
  }

  // Get the latest status from Stripe and save it on the store
  let status;
  try {
    status = await syncConnectStatus({
      client: requireConnectClient(apiPorts),
      storeId: store.id,
      accountId: store.stripeAccountId,
    });
  } catch {
    // Status unknown: don't move the onboarding flow forward blindly
    redirect(next ? "/onboarding/stripe" : "/dashboard/settings/payments");
  }
  // An agent may have handed the same step to the user: it is done too.
  if (status.detailsSubmitted) {
    await completeActiveHandoff(store.id, "stripe_connect_onboarding");
  }

  // Status synced — resume the interrupted flow without the settings screen.
  // Stripe also sends users here when they bail out of the KYC ("Return to
  // Louez"): only move the flow forward once the form was actually submitted;
  // otherwise land back on the reservation-mode step so they can re-choose.
  if (next) {
    redirect(status.detailsSubmitted ? next : "/onboarding/stripe");
  }

  const isActive = status.chargesEnabled && status.detailsSubmitted;

  return (
    <>
      <DashboardBreadcrumbLabel
        label={isActive ? t("callback.successTitle") : t("callback.incompleteTitle")}
      />
      <div className="flex min-h-[50vh] items-center justify-center">
        <Card className="w-full max-w-md">
          <CardHeader className="text-center">
            <CardTitle className="flex items-center justify-center gap-2">
              {isActive ? (
                <CheckCircleIcon className="h-5 w-5 shrink-0 text-green-500" />
              ) : (
                <WarningIcon className="h-5 w-5 shrink-0 text-yellow-500" />
              )}
              {isActive ? t("callback.successTitle") : t("callback.incompleteTitle")}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-center">
            <p className="text-muted-foreground">
              {isActive ? t("callback.successDescription") : t("callback.incompleteDescription")}
            </p>
            <Button render={<Link href="/dashboard/settings/payments" />} className="w-full">
              {t("callback.backToSettings")}
            </Button>
          </CardContent>
        </Card>
      </div>
    </>
  );
}

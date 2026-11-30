import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { getCurrentStore, hasPermission } from "@/lib/store-context";
import { apiPorts } from "@/lib/api/ports";
import { createOnboardingLink } from "@louez/api/adapters/stripe-connect";
import {
  getStoreStripeMigrationState,
  requireConnectClient,
} from "@louez/api/services/stripe-connect";
import { Card, CardContent, CardHeader, CardTitle } from "@louez/ui";
import { Button } from "@louez/ui";
import { WarningIcon } from "@louez/ui/icons";
import Link from "next/link";

import { DashboardBreadcrumbLabel } from "@/components/dashboard/dashboard-breadcrumbs-context";

import {
  STRIPE_MIGRATION_MODE,
  sanitizeStripeNextPath,
  stripeMigrationReturnUrls,
  stripeReturnUrls,
} from "../stripe-return";

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

export default async function StripeRefreshPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; mode?: string }>;
}) {
  const store = await getCurrentStore();

  if (!store) {
    redirect("/onboarding");
  }

  if (!hasPermission(store.role, "manage_settings")) {
    redirect("/dashboard/settings/payments");
  }

  const params = await searchParams;
  // Preserve the launching flow's return path across link regeneration
  const next = sanitizeStripeNextPath(params.next);

  const t = await getTranslations("dashboard.settings.payments");

  // The store's own account being onboarded to replace its active one gets the new link,
  // never the active account, which keeps taking payments meanwhile.
  const { onboarding } = await getStoreStripeMigrationState({ storeId: store.id });
  if (!onboarding && params.mode === STRIPE_MIGRATION_MODE) {
    // Nothing is onboarding any more: switched, or given up.
    redirect("/dashboard/settings/payments");
  }
  const accountId = onboarding?.accountId ?? store.stripeAccountId;

  // If no Stripe account, redirect back
  if (!accountId) {
    redirect(next ?? "/dashboard/settings/payments");
  }

  // Create new onboarding link
  let newUrl: string | null = null;
  try {
    const { returnUrl, refreshUrl } = onboarding
      ? stripeMigrationReturnUrls()
      : stripeReturnUrls(next);
    newUrl = await createOnboardingLink(requireConnectClient(apiPorts), accountId, {
      returnUrl,
      refreshUrl,
    });
  } catch {
    // Failed to create link, show manual option
  }

  // If we got a new URL, redirect immediately
  if (newUrl) {
    redirect(newUrl);
  }

  // Otherwise show error page
  return (
    <>
      <DashboardBreadcrumbLabel label={t("refresh.title")} />
      <div className="flex min-h-[50vh] items-center justify-center">
        <Card className="w-full max-w-md">
          <CardHeader className="text-center">
            <CardTitle className="flex items-center justify-center gap-2">
              <WarningIcon className="h-5 w-5 shrink-0 text-muted-foreground" />
              {t("refresh.title")}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-center">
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

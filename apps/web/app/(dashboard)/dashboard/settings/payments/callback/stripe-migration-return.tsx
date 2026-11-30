import { getTranslations } from "next-intl/server";
import Link from "next/link";

import { Button, Card, CardContent, CardHeader, CardTitle } from "@louez/ui";
import { CheckCircleIcon, ClockIcon } from "@louez/ui/icons";

import { DashboardBreadcrumbLabel } from "@/components/dashboard/dashboard-breadcrumbs-context";
import type { StripeMigrationReturn } from "@/lib/stripe/account-migration-core";

import { STRIPE_MIGRATION_MODE } from "../stripe-return";

/**
 * The return from the onboarding of the store's own Stripe account: its new payments
 * reach it from now on, with Stripe's delay on a new account's first payout; or the
 * onboarding is still under way, the active account taking the store's payments
 * meanwhile, and can be resumed.
 */
export const StripeMigrationReturnCard = async ({
  outcome,
}: {
  outcome: Exclude<StripeMigrationReturn, { kind: "none" }>;
}) => {
  const t = await getTranslations("dashboard.stripeAccountMigration");
  const tPayments = await getTranslations("dashboard.settings.payments");
  const switched = outcome.kind === "switched";
  const title = switched ? t("switched.title") : t("onboardingStatus");

  return (
    <>
      <DashboardBreadcrumbLabel label={title} />
      <div className="flex min-h-[50vh] items-center justify-center">
        <Card className="w-full max-w-md">
          <CardHeader className="text-center">
            <CardTitle className="flex items-center justify-center gap-2 text-balance">
              {switched ? (
                <CheckCircleIcon className="size-5 shrink-0 text-green-500" />
              ) : (
                <ClockIcon className="text-muted-foreground size-5 shrink-0" />
              )}
              {title}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-center">
            {switched ? (
              <>
                <p className="text-muted-foreground text-sm">{t("switched.firstPayout")}</p>
                {outcome.payoutsEnabled === false && (
                  <p className="text-muted-foreground text-sm">{t("switched.payoutsPending")}</p>
                )}
              </>
            ) : (
              <p className="text-muted-foreground text-sm">{t("inProgress")}</p>
            )}
            <div className="flex flex-col gap-2">
              {!switched && (
                // A plain link: the refresh page asks Stripe for a new link, never on prefetch.
                <Button
                  render={
                    <a
                      href={`/dashboard/settings/payments/refresh?mode=${STRIPE_MIGRATION_MODE}`}
                    />
                  }
                  className="w-full"
                >
                  {t("resume")}
                </Button>
              )}
              <Button
                render={<Link href="/dashboard/settings/payments" />}
                variant={switched ? "default" : "outline"}
                className="w-full"
              >
                {tPayments("callback.backToSettings")}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </>
  );
};

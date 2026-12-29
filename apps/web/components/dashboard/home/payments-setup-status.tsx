"use client";

import Link from "next/link";

import { ArrowRight } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";

import { SetupProgressRing } from "@/components/dashboard/setup/setup-progress-ring";
import { useStoreHasPermission } from "@/contexts/store-context";
import {
  PAYMENTS_SETUP_PROGRESS,
  type PaymentsSetupState,
} from "@/lib/dashboard/util.payments-setup";

import { HomeRowTile } from "./home-row-tile";
import { useStartStripeOnboarding } from "./use-start-stripe-onboarding";

/**
 * A line at the top of the requests card, for a store that chose online
 * payment at onboarding and that nothing charges for yet, once its first
 * day is behind it (the first-day path says it before). It cannot be closed:
 * it leaves once payments run. A row of the card, not a block on it: no
 * fill, a hairline under it sets it apart from the requests. It leads with
 * the warning-tone ring of something started and not finished (the
 * `unfinished` row tile), filled as far as Stripe is; then where it stands,
 * what it takes, and the one action. While Stripe verifies, prod's way
 * through stays: Stripe may ask for more after the form, so « Continuer la
 * configuration » reopens it, beside the payment settings.
 */
export const PaymentsSetupStatus = ({ state }: { state: PaymentsSetupState }) => {
  const canManage = useStoreHasPermission("manage_settings");
  const t = useTranslations("dashboard.home.paymentsStatus");
  const tStripe = useTranslations("dashboard.home.reeentStripe");
  const { start, isPending } = useStartStripeOnboarding();
  const verifying = state === "verifying";
  // A service still to choose reads as Stripe not started: only the way there differs.
  const words = state === "choose" ? "start" : state;

  return (
    <div className="border-border flex items-center gap-l edge-b-s px-xxs pt-xs pb-l">
      <HomeRowTile tone="unfinished">
        <SetupProgressRing
          progress={PAYMENTS_SETUP_PROGRESS[state]}
          tone="unfinished"
          className="size-5.5"
        />
      </HomeRowTile>
      <div className="min-w-0 flex-1">
        <p className="truncate text-body-m font-heavy">{t(`${words}Title`)}</p>
        <p className="text-muted-foreground truncate text-body-s">{t(`${words}Text`)}</p>
      </div>
      {verifying ? (
        <div className="flex shrink-0 flex-col items-end gap-xs sm:flex-row sm:items-center sm:gap-l">
          <Button
            variant="link"
            size="inline"
            className="text-muted-foreground"
            render={<Link href="/dashboard/settings/payments" />}
          >
            {tStripe("paymentSettings")}
          </Button>
          {canManage && (
            <Button
              variant="link"
              size="inline"
              onClick={start}
              isPending={isPending}
              className="text-primary-ink font-heavy"
            >
              {tStripe("continueSetup")}
              <ArrowRight />
            </Button>
          )}
        </div>
      ) : (
        canManage && (
          <Button
            variant="link"
            size="inline"
            {...(state === "choose"
              ? { render: <Link href="/dashboard/settings/payments" /> }
              : { onClick: start, isPending })}
            className="text-primary-ink shrink-0 font-heavy"
          >
            {t(`${words}Action`)}
            <ArrowRight />
          </Button>
        )
      )}
    </div>
  );
};

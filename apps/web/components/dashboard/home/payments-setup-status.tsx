"use client";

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
 * payment at onboarding and whose Stripe does not charge yet, once its first
 * day is behind it (the first-day path says it before). It cannot be closed:
 * it leaves once Stripe charges. A row of the card, not a block on it: no
 * fill, a hairline under it sets it apart from the requests. It leads with
 * the orange ring of something started and not finished, filled as far as
 * Stripe is; then where it stands, what it takes, and the one action.
 */
export const PaymentsSetupStatus = ({ state }: { state: PaymentsSetupState }) => {
  const canManage = useStoreHasPermission("manage_settings");
  const t = useTranslations("dashboard.home.paymentsStatus");
  const { start, isPending } = useStartStripeOnboarding();
  const verifying = state === "verifying";

  return (
    <div className="border-border flex items-center gap-3 border-b px-0.5 pt-1 pb-3">
      <HomeRowTile tone="unfinished">
        <SetupProgressRing
          progress={PAYMENTS_SETUP_PROGRESS[state]}
          tone="unfinished"
          className="size-5.5"
        />
      </HomeRowTile>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{t(`${state}Title`)}</p>
        <p className="text-muted-foreground truncate text-xs">{t(`${state}Text`)}</p>
      </div>
      {canManage && !verifying && (
        <Button
          variant="link"
          size="sm"
          onClick={start}
          isPending={isPending}
          className="text-primary-ink h-auto shrink-0 px-0 font-semibold in-[.theme-lagon]:h-auto in-[.theme-lagon]:px-0"
        >
          {t(`${state}Action`)}
          <ArrowRight />
        </Button>
      )}
    </div>
  );
};

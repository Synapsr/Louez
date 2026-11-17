"use client";

import { ArrowRight, Clock, CreditCard } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";
import { cn } from "@louez/utils";

import { useStoreHasPermission } from "@/contexts/store-context";
import type { PaymentsSetupState } from "@/lib/dashboard/util.payments-setup";

import { useStartStripeOnboarding } from "./use-start-stripe-onboarding";

/**
 * A line at the top of the requests card, for a store that chose online
 * payment at onboarding and whose Stripe does not charge yet, once its first
 * day is behind it (the first-day path says it before). It cannot be closed:
 * it leaves once Stripe charges. Two short lines — where it stands, what it
 * means or takes — and the one action on the side. Amber while Stripe checks
 * (nothing to do), blue while something is left to do.
 */
export const PaymentsSetupStatus = ({ state }: { state: PaymentsSetupState }) => {
  const canManage = useStoreHasPermission("manage_settings");
  const t = useTranslations("dashboard.home.paymentsStatus");
  const { start, isPending } = useStartStripeOnboarding();
  const verifying = state === "verifying";
  const Icon = verifying ? Clock : CreditCard;

  return (
    <div
      className={cn(
        "flex items-center gap-3 rounded-xl px-3 py-2.5",
        verifying ? "bg-badge-warning-background/60" : "bg-accent",
      )}
    >
      <Icon
        aria-hidden
        className={cn(
          "size-4 shrink-0",
          verifying ? "text-badge-warning-foreground" : "text-primary-ink",
        )}
      />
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

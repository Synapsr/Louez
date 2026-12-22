"use client";

import { useState, useTransition } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { useMutation } from "@tanstack/react-query";
import { CalendarDays, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";

import { Alert, AlertDescription, Button } from "@louez/ui";

import { SettingsSection } from "@/components/dashboard/settings-section";
import { subscriptionMutations } from "@/lib/queries/subscription.queries";

import { PayAsYouGoPricing, type PricingBand } from "./pay-as-you-go-pricing";

type PayAsYouGoPreviewProps = {
  /** True when the store has an active paid plan → activation is deferred. */
  isPaidPlan: boolean;
} & (
  | {
      /** Louez's own pricing, for a store Louez's legacy code bills. */
      flatRateCents: number | null;
      bands: PricingBand[];
      currency: string;
      offerLabel?: undefined;
    }
  | {
      /**
       * For a store the billing service bills: the service's words for the offer it
       * returns to, in place of Louez's pricing; null until Louez holds a policy.
       */
      offerLabel: string | null;
    }
);

/**
 * The switch to pay-as-you-go, before it is made: laid out like the current plan's
 * card (the name, what it costs, the action on the right), then how it bills.
 */
export function PayAsYouGoPreview(props: PayAsYouGoPreviewProps) {
  const { isPaidPlan } = props;
  const t = useTranslations("dashboard.settings.subscription");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState(false);
  const switchToPayAsYouGo = useMutation(subscriptionMutations.switchToPayAsYouGo());

  const handleActivate = () => {
    setError(false);
    startTransition(async () => {
      try {
        await switchToPayAsYouGo.mutateAsync({});
      } catch {
        setError(true);
        return;
      }
      router.push("/dashboard/settings/subscription");
      router.refresh();
    });
  };

  return (
    <div className="space-y-xl sm:space-y-xxl">
      <Link
        href="/dashboard/settings/subscription"
        className="text-muted-foreground hover:text-foreground inline-flex items-center gap-xs text-body-m"
      >
        <ChevronRight className="size-4 rotate-180" />
        {t("payAsYouGo.backToPlans")}
      </Link>

      {error && (
        <Alert variant="error">
          <AlertDescription>{t("payAsYouGo.switchError")}</AlertDescription>
        </Alert>
      )}

      <SettingsSection>
        <div className="min-w-0 space-y-xl">
          <div className="flex flex-col gap-l @xl/section:flex-row @xl/section:items-start @xl/section:justify-between">
            <div className="min-w-0 space-y-xs">
              <div className="flex flex-wrap items-baseline gap-x-m gap-y-xs">
                <h2 className="text-display-xxs font-heavy">{t("payAsYouGo.previewTitle")}</h2>
                {props.offerLabel !== undefined && (
                  <span className="text-muted-foreground text-body-l">
                    {props.offerLabel ?? t("currentPlan.offerPending")}
                  </span>
                )}
              </div>
              <p className="text-muted-foreground text-body-m">
                {t("payAsYouGo.previewDescription")}
              </p>
            </div>
            <Button className="shrink-0" onClick={handleActivate} isPending={isPending}>
              {t("payAsYouGo.activate")}
            </Button>
          </div>

          <div className="space-y-s">
            <p className="text-body-m font-medium">{t("payAsYouGo.previewHowTitle")}</p>
            <p className="text-muted-foreground max-w-prose text-body-m">
              {t("payAsYouGo.previewHowDescription")}
            </p>
          </div>

          {isPaidPlan && (
            <p className="text-muted-foreground flex max-w-prose items-start gap-m text-body-m">
              <CalendarDays aria-hidden className="mt-xxs size-4 shrink-0" />
              {t("payAsYouGo.deferredNote")}
            </p>
          )}
        </div>
      </SettingsSection>

      {props.offerLabel === undefined && (
        <PayAsYouGoPricing
          flatRateCents={props.flatRateCents}
          bands={props.bands}
          currency={props.currency}
        />
      )}
    </div>
  );
}

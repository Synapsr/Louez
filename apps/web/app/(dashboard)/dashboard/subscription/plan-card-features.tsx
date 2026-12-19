"use client";

import { useTranslations } from "next-intl";

import { CheckIcon } from "@louez/ui/icons";
import { AiFillIcon } from "@louez/ui/icons/fill";
import type { PlanFeatures } from "@louez/types";
import { cn } from "@louez/utils";

interface PlanCardFeaturesProps {
  features: PlanFeatures;
  aiCreditsEnabled: boolean;
  ultra?: boolean;
}

/**
 * Shared feature breakdown for the Pro and Ultra cards on both the subscription
 * grid and the pay-as-you-go upgrade section, matching the landing DA cards:
 * 1. Three capacity lines with circled checkmarks (bookings, products, collaborators)
 * 2. Four feature lines below a subtle divider (2 shared core lines + 2 plan differentiators)
 * 3. Bottom "En bonus" box with filled sparkle icons (AI credits + reminder SMS)
 */
export const PlanCardFeatures = ({
  features,
  aiCreditsEnabled,
  ultra = false,
}: PlanCardFeaturesProps) => {
  const t = useTranslations("dashboard.settings.subscription.plans");

  const capacityLines: string[] = [
    features.maxReservationsPerMonth === null
      ? t("features.unlimitedReservations")
      : t("features.upToReservations", { count: features.maxReservationsPerMonth }),
    features.maxProducts === null
      ? features.maxCustomers === null
        ? t("features.unlimitedProductsAndCustomers")
        : t("features.unlimitedProducts")
      : t("features.maxProducts", { count: features.maxProducts }),
    features.maxCollaborators === null
      ? t("features.unlimitedCollaborators")
      : t("features.youPlusCollaborators", { count: features.maxCollaborators }),
  ];

  const featureLines = [
    ultra && features.whiteLabel
      ? t("features.everythingInProWhiteLabel")
      : t("features.coreRental"),
  ];
  if (!ultra && features.onlinePayment) {
    featureLines.push(t("features.onlinePaymentDeposit"));
  }

  if (ultra) {
    if (features.multiStoreDashboard) featureLines.push(t("features.multiStoreDashboard"));
    if (features.aiPhone) featureLines.push(t("features.aiPhoneCard"));
    if (features.prioritySupport || features.phoneSupport) {
      featureLines.push(t("features.priorityPhoneSupport"));
    }
  } else {
    if (features.customDomain) featureLines.push(t("features.ownCustomDomain"));
    if (features.reviewBoosterAutomation) featureLines.push(t("features.automatedReviews"));
  }

  const bonusLines: string[] = [];
  if (aiCreditsEnabled && features.aiCreditsPerMonth) {
    bonusLines.push(t("features.bonusAiCredits", { count: features.aiCreditsPerMonth }));
  }
  if (features.maxSmsPerMonth !== null && features.maxSmsPerMonth > 0) {
    bonusLines.push(t("features.bonusSms", { count: features.maxSmsPerMonth }));
  }

  return (
    <div className="flex flex-1 flex-col gap-l">
      <ul className="space-y-s text-body-m font-medium">
        {capacityLines.map((line) => (
          <li key={line} className="flex items-start gap-m leading-5">
            <span
              className={cn(
                "mt-px grid size-[18px] shrink-0 place-items-center corner-full",
                ultra ? "bg-white/14 text-white" : "bg-muted text-foreground",
              )}
            >
              <CheckIcon aria-hidden className="size-[11px]" />
            </span>
            <span className="min-w-0">{line}</span>
          </li>
        ))}
      </ul>

      {featureLines.length > 0 && (
        <ul
          className={cn(
            "space-y-s border-t pt-l text-body-m leading-5",
            ultra ? "border-white/15 text-white/75" : "border-border text-muted-foreground",
          )}
        >
          {featureLines.map((line) => (
            <li key={line} className="flex items-start gap-m">
              <span
                className={cn(
                  "mt-px grid size-[18px] shrink-0 place-items-center corner-full",
                  ultra ? "text-white/70" : "text-muted-foreground",
                )}
              >
                <CheckIcon aria-hidden className="size-[11px]" />
              </span>
              <span className="min-w-0">{line}</span>
            </li>
          ))}
        </ul>
      )}

      {bonusLines.length > 0 && (
        <div
          className={cn(
            "mt-auto corner-m px-l py-m",
            ultra ? "bg-white/8 ring-1 ring-white/15 ring-inset" : "bg-muted/70",
          )}
        >
          <p
            className={cn(
              "text-[11px] font-medium tracking-[0.02em]",
              ultra ? "text-white/70" : "text-muted-foreground",
            )}
          >
            {t("bonus")}
          </p>
          <ul className="mt-s space-y-xs text-body-m font-medium leading-5">
            {bonusLines.map((line) => (
              <li key={line} className="flex items-start gap-m">
                <AiFillIcon
                  aria-hidden
                  className={cn(
                    "mt-[3px] size-[13px] shrink-0",
                    ultra ? "text-white" : "text-foreground",
                  )}
                />
                <span className="min-w-0">{line}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};

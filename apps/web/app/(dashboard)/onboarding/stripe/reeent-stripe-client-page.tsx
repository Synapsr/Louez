"use client";

import { useRouter } from "next/navigation";

import { Info } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button, Card } from "@louez/ui";

import { OnboardingStepHeader } from "../_components/step-header";
import { useCompleteOnboarding } from "../_lib/use-complete-onboarding";
import { useDraftPreview } from "../_lib/use-draft-preview";
import { useStripeConnectStart } from "../_lib/use-stripe-connect-start";

/**
 * Stripe step for loueurs reeent sent over. The reeent publication checklist
 * requires operational Stripe charges, so a store in `request` mode never gets
 * published there — offering the choice would hand them a store that misses
 * the very marketplace they signed up for. The step keeps `payment` mode and
 * only asks when: now, or later from the dashboard.
 */
export const ReeentStripeClientPage = () => {
  const router = useRouter();
  const t = useTranslations("onboarding.stripe");
  const tCommon = useTranslations("common");
  const { complete, isPending } = useCompleteOnboarding();
  useDraftPreview();
  const { startStripeConnect, isConnecting, hasPendingAccount } = useStripeConnectStart({
    fromReeent: true,
  });

  return (
    <>
      <OnboardingStepHeader title={t("reeent.title")} description={t("reeent.description")} />
      <div className="space-y-xxl">
        {/* The right panel expands on all of this, but it is hidden below lg:
              the reasoning has to survive on its own here. */}
        <Card variant="inset" render={<section />} className="gap-m corner-l p-xl">
          <h2 className="text-body-m font-medium">{t("reeent.whyTitle")}</h2>
          <p className="text-muted-foreground text-body-m">{t("reeent.why1")}</p>
          <p className="text-muted-foreground text-body-m">{t("reeent.why2")}</p>
        </Card>

        <div className="flex gap-l">
          <Info className="text-muted-foreground mt-xxs size-4 shrink-0" />
          <p className="text-muted-foreground text-body-m">{t("reeent.withoutStripe")}</p>
        </div>

        {/* One action group: the primary row and its "later" escape hatch sit
              tight together, and "later" stays a ghost so the screen keeps a
              single primary CTA. */}
        <div className="space-y-m pt-m">
          <div className="flex items-center gap-l">
            <Button
              type="button"
              variant="ghost"
              onClick={() => router.push("/onboarding/branding")}
              disabled={isPending || isConnecting}
            >
              {tCommon("back")}
            </Button>
            <Button
              type="button"
              className="flex-1"
              onClick={startStripeConnect}
              isPending={isConnecting}
              disabled={isPending}
            >
              {t(hasPendingAccount ? "panel.payment.resumeNow" : "panel.payment.configureNow")}
            </Button>
          </div>
          <Button
            type="button"
            variant="ghost"
            className="w-full"
            onClick={() => complete("payment")}
            disabled={isConnecting}
            isPending={isPending}
          >
            {t("reeent.later")}
          </Button>
          <p className="text-muted-foreground text-body-s">{t("reeent.laterNote")}</p>
        </div>
      </div>
    </>
  );
};

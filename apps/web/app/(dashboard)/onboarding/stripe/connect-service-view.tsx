"use client";

import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";

import { ProcessorSteps } from "@/app/(dashboard)/dashboard/settings/payments/processors/[processor]/processor-steps";
import type { StoreProcessor } from "@/app/(dashboard)/dashboard/settings/payments/util.payment-processors";

import { OnboardingStepHeader } from "../_components/step-header";

interface ConnectServiceViewProps {
  processor: StoreProcessor;
  /** The online store's address, for a service that only serves the sites it knows. */
  storeUrl: string;
  isPending: boolean;
  onBack: () => void;
  onLater: () => void;
  onConnected: () => void;
}

/** The second half of the payment step, for a service joined with a key: the settings' own steps. */
export const ConnectServiceView = ({
  processor,
  storeUrl,
  isPending,
  onBack,
  onLater,
  onConnected,
}: ConnectServiceViewProps) => {
  const t = useTranslations("onboarding.stripe");
  const tProcessors = useTranslations("dashboard.settings.payments.processors");
  const tCommon = useTranslations("common");
  const { name } = processor;

  return (
    <div className="animate-in fade-in duration-300 motion-reduce:animate-none">
      <OnboardingStepHeader
        title={tProcessors("connectName", { name })}
        description={tProcessors("setup.description", { name })}
      />
      <ProcessorSteps
        processor={processor}
        use="payments"
        storeUrl={storeUrl}
        disabled={isPending}
        onDone={onConnected}
      />
      <div className="flex flex-wrap items-center gap-l pt-xxl">
        <Button type="button" touch variant="ghost" onClick={onBack} disabled={isPending}>
          {tCommon("back")}
        </Button>
        <Button type="button" touch variant="outline" onClick={onLater} isPending={isPending}>
          {t("reeent.later")}
        </Button>
      </div>
    </div>
  );
};

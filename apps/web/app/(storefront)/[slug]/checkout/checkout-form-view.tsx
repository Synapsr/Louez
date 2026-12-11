"use client";

import type { ComponentProps, ReactNode, Ref } from "react";
import { useTranslations } from "next-intl";
import { Progress } from "@louez/ui";
import { BackLink } from "@/components/storefront/ui/back-link";
import { SectionHeader } from "@/components/storefront/ui/section-header";
import type { StepId } from "@/app/(storefront)/[slug]/checkout/checkout.types";
import { CheckoutOrderSummary } from "@/app/(storefront)/[slug]/checkout/components/checkout-order-summary";
import { CheckoutSummaryBar } from "@/app/(storefront)/[slug]/checkout/components/checkout-summary-bar";

interface CheckoutFormViewProps {
  returnHref: string;
  steps: StepId[];
  currentStep: StepId;
  summaryProps: ComponentProps<typeof CheckoutOrderSummary>;
  stepRef?: Ref<HTMLDivElement>;
  error?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}

/** Checkout layout shared by the live form and supplied-data previews. */
export const CheckoutFormView = ({
  returnHref,
  steps,
  currentStep,
  summaryProps,
  stepRef,
  error,
  children,
  footer,
}: CheckoutFormViewProps) => {
  const t = useTranslations("storefront.checkout");
  const currentStepIndex = steps.indexOf(currentStep);
  return (
    <div className="flex flex-col gap-xxl">
      <div className="flex flex-col gap-m">
        <BackLink href={returnHref} />
        <SectionHeader title={t("title")} level="h1" className="mb-zero sm:mb-zero" />
      </div>

      <CheckoutSummaryBar {...summaryProps} />

      {/* One segment per step; the steps count from 1 for assistive tech. */}
      <Progress
        segments={steps.length}
        size="xs"
        value={currentStepIndex + 1}
        aria-valuemin={1}
        aria-label={t("title")}
        aria-valuetext={
          currentStep === "delivery" ? t("fulfillmentTitle") : t(`steps.${currentStep}`)
        }
      />

      <div className="grid items-start gap-xxl lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-[calc(var(--space-xxl)*4/3)]">
        <div ref={stepRef} className="min-w-0 scroll-mt-4">
          {error}

          {children}
        </div>

        <aside
          className="hidden lg:sticky lg:top-4 lg:block"
          data-demo-target="checkout-order-summary"
        >
          <CheckoutOrderSummary {...summaryProps} />
        </aside>
      </div>

      {footer}
    </div>
  );
};

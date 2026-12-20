"use client";

import { useTranslations } from "next-intl";

import { PAYMENT_BENEFITS, PAYMENT_KYC_STEPS } from "../_lib/stripe-panel-content";
import { PanelSectionTitle } from "./panel-section-title";

/**
 * Right-column companion of the Stripe step for loueurs reeent sent over. It
 * only explains — the single CTA of that variant lives in the left column, so
 * the screen never asks the same thing twice — and it starts with where the
 * money goes, the question that decides whether Stripe feels safe.
 */
export const ReeentPaymentPanel = () => {
  const t = useTranslations("onboarding.stripe.reeent");
  const tPanel = useTranslations("onboarding.stripe.panel.payment");

  return (
    <div className="animate-in fade-in slide-in-from-bottom-2 space-y-[calc(var(--space-xxl)*4/3)] duration-500">
      <section className="space-y-xl">
        <PanelSectionTitle>{t("panelWhyTitle")}</PanelSectionTitle>
        <div className="space-y-l">
          <p className="text-body-m">{t("why1")}</p>
          <p className="text-body-m">{t("why2")}</p>
          <p className="text-muted-foreground text-body-m">{t("withoutStripe")}</p>
        </div>
      </section>

      <section className="space-y-xl">
        <PanelSectionTitle>{tPanel("benefitsTitle")}</PanelSectionTitle>
        <ul className="space-y-l">
          {PAYMENT_BENEFITS.map(({ key, icon: Icon }) => (
            <li key={key} className="flex items-center gap-l">
              <Icon className="text-muted-foreground size-4 shrink-0" />
              <p className="text-body-m">{tPanel(key)}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-xl">
        <PanelSectionTitle>{tPanel("kycTitle")}</PanelSectionTitle>
        <ol className="space-y-l">
          {PAYMENT_KYC_STEPS.map((key, index) => (
            <li key={key} className="flex gap-l">
              <span className="text-muted-foreground w-4 shrink-0 text-body-m tabular-nums">
                {index + 1}.
              </span>
              <p className="text-body-m">{tPanel(key)}</p>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
};

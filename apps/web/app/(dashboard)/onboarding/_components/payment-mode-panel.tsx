"use client";

import { useId } from "react";

import { Check, Minus } from "lucide-react";
import { useTranslations } from "next-intl";

import { useOnboardingPreview } from "../_lib/preview-context";
import { PAYMENT_BENEFIT_CARDS, PAYMENT_KYC_STEPS } from "../_lib/stripe-panel-content";
import { PanelSectionTitle } from "./panel-section-title";
import { PanelSteps } from "./panel-steps";
import { ReeentPaymentPanel } from "./reeent-payment-panel";

function PaymentPanel() {
  const t = useTranslations("onboarding.stripe.panel.payment");
  const iconId = useId();

  return (
    <div
      key="payment"
      className="animate-in fade-in slide-in-from-bottom-2 space-y-[calc(var(--space-xxl)*1.25)] duration-500"
    >
      <h2 className="text-body-xl font-heavy text-balance">{t("headline")}</h2>

      <section className="space-y-l">
        <PanelSectionTitle>{t("benefitsTitle")}</PanelSectionTitle>
        <div className="grid grid-cols-2 gap-l">
          {PAYMENT_BENEFIT_CARDS.map(({ key, icon: Icon }) => (
            <div key={key} className="bg-card shadow-card flex flex-col gap-l corner-l p-xl">
              <Icon uniqueId={`${iconId}-${key}`} size={32} />
              <p className="text-body-m">{t(key)}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-l">
        <PanelSectionTitle>{t("kycTitle")}</PanelSectionTitle>
        <PanelSteps steps={PAYMENT_KYC_STEPS.map((key) => ({ key, title: t(key) }))} />
      </section>

      <p className="text-muted-foreground text-body-m">
        <span className="text-foreground font-heavy">{t("laterTitle")}</span> {t("laterBody")}
      </p>
    </div>
  );
}

function RequestPanel() {
  const t = useTranslations("onboarding.stripe.panel.request");

  // Five events folded into three steps: each one pairs what happens with
  // what follows from it.
  const steps = [
    { key: "send", title: t("step1"), detail: t("step2") },
    { key: "decide", title: t("step3"), detail: t("step4") },
    { key: "collect", title: t("step5"), detail: t("pros3") },
  ];

  return (
    <div
      key="request"
      className="animate-in fade-in slide-in-from-bottom-2 space-y-[calc(var(--space-xxl)*1.25)] duration-500"
    >
      <h2 className="text-body-xl font-heavy text-balance">{t("headline")}</h2>

      <section className="space-y-l">
        <PanelSectionTitle>{t("howTitle")}</PanelSectionTitle>
        <PanelSteps steps={steps} />
      </section>

      <section className="space-y-l">
        <PanelSectionTitle>{t("goodToKnow")}</PanelSectionTitle>
        <ul className="space-y-m text-body-m">
          {(["pros1", "pros2"] as const).map((key) => (
            <li key={key} className="flex items-center gap-l">
              <Check className="size-4 shrink-0 text-success" />
              {t(key)}
            </li>
          ))}
          {(["cons1", "cons2", "cons3"] as const).map((key) => (
            <li key={key} className="text-muted-foreground flex items-center gap-l">
              <Minus className="size-4 shrink-0 text-warning-ink" />
              {t(key)}
            </li>
          ))}
        </ul>
      </section>

      <p className="text-muted-foreground text-body-m">{t("switchNote")}</p>
    </div>
  );
}

/**
 * Right-column companion of the reservation-mode step: instead of the
 * storefront preview, it explains the selected mode (Stripe benefits + KYC
 * steps vs. how manual mode works and its trade-offs) and follows the radio
 * selection live. It holds no action: the step's buttons sit under the choice.
 *
 * Loueurs coming from reeent have no mode to choose — reeent only publishes
 * stores that can charge online — so they get the explanation-only variant.
 */
export function PaymentModePanel({ fromReeent }: { fromReeent: boolean }) {
  const { preview } = useOnboardingPreview();

  if (fromReeent) return <ReeentPaymentPanel />;

  return preview.reservationMode === "payment" ? <PaymentPanel /> : <RequestPanel />;
}

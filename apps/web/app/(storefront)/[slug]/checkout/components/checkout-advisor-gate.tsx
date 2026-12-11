"use client";

import { useState } from "react";

import { AdvisorRecommendedCard } from "@/components/storefront/advisor/advisor-recommended-card";

import type { CheckoutAdvisorGate } from "../hooks/use-checkout-advisor-gate";

type CheckoutAdvisorGateProps = {
  gate: CheckoutAdvisorGate;
};

/**
 * Recommended-mode advisor participation in the confirm step: a dismissible,
 * non-blocking suggestion to open the floating advisor. Required mode is
 * handled inline by CheckoutAdvisorVerificationPanel, not here.
 */
export const CheckoutAdvisorGateCard = ({ gate }: CheckoutAdvisorGateProps) => {
  const [dismissed, setDismissed] = useState(false);

  if (!gate.isActive || gate.isRequired || dismissed) return null;

  return (
    <div className="mb-xl">
      <AdvisorRecommendedCard onAsk={gate.openAdvisor} onDismiss={() => setDismissed(true)} />
    </div>
  );
};

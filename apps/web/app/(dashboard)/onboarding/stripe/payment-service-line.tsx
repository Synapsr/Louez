"use client";

import { useState } from "react";

import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";

import type { PaymentService } from "@/app/(dashboard)/dashboard/settings/payments/util.payment-processors";

import { ChangeServiceDialog } from "./change-service-dialog";

interface PaymentServiceLineProps {
  /** What can open the store's payments, the one Louez recommends first. */
  services: PaymentService[];
  service: PaymentService;
  onChoose: (key: PaymentService["key"]) => void;
}

/**
 * One quiet line for the few who already have an account elsewhere. Most owners have never
 * heard of any of these services: the recommended one is taken for them, and nothing shows
 * when there is no other.
 */
export const PaymentServiceLine = ({ services, service, onChoose }: PaymentServiceLineProps) => {
  const t = useTranslations("onboarding.stripe.service");
  const tProcessors = useTranslations("dashboard.settings.payments.processors");
  const [isOpen, setIsOpen] = useState(false);

  if (service.inUse) {
    return (
      <p className="text-muted-foreground text-body-s">
        {tProcessors("inUseDescription", { name: service.name })}
      </p>
    );
  }
  if (services.length < 2) return null;

  return (
    <p className="text-muted-foreground text-body-s">
      {t("line", { name: service.name })}{" "}
      <Button
        type="button"
        variant="link"
        size="inline"
        className="text-body-s underline"
        onClick={() => setIsOpen(true)}
      >
        {t("change")}
      </Button>
      <ChangeServiceDialog
        services={services}
        service={service}
        open={isOpen}
        onOpenChange={setIsOpen}
        onChoose={onChoose}
      />
    </p>
  );
};

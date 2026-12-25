"use client";

import { useTranslations } from "next-intl";

import { Badge } from "@louez/ui";
import { RadioCard, RadioCardGroup, RadioCardTitle } from "@louez/ui/components/radio-card";

import { useMeansLabel } from "@/app/(dashboard)/dashboard/settings/payments/use-means-label";
import type { PaymentService } from "@/app/(dashboard)/dashboard/settings/payments/util.payment-processors";

import { ServiceLogo } from "./service-logo";

interface PaymentServicePickerProps {
  services: PaymentService[];
  service: PaymentService;
  onChoose: (key: PaymentService["key"]) => void;
}

/**
 * Which service takes the online payments, right under the mode that needs one. Only those
 * that serve the store's country are listed; a single one is named, not asked.
 */
export const PaymentServicePicker = ({
  services,
  service,
  onChoose,
}: PaymentServicePickerProps) => {
  const t = useTranslations("onboarding.stripe");
  const tProcessors = useTranslations("dashboard.settings.payments.processors");
  const meansOf = useMeansLabel();
  const recommended = services.length > 1 && service.processor === null;
  const means = meansOf(service.processor?.key ?? "stripe");

  return (
    <div className="space-y-m">
      <p id="payment-service-label" className="text-body-m font-medium">
        {t("service.label")}
      </p>
      {services.length > 1 ? (
        <RadioCardGroup
          density="pill"
          aria-labelledby="payment-service-label"
          value={service.key}
          onValueChange={onChoose}
        >
          {services.map(({ key, name, logo }) => (
            <RadioCard key={key} value={key} className="pl-s">
              <ServiceLogo src={logo} className="size-6" />
              <RadioCardTitle>{name}</RadioCardTitle>
            </RadioCard>
          ))}
        </RadioCardGroup>
      ) : (
        <div className="flex items-center gap-m">
          <ServiceLogo src={service.logo} className="size-9" />
          <span className="text-body-m font-heavy">{service.name}</span>
          {service.inUse && <Badge variant="success">{tProcessors("connected")}</Badge>}
        </div>
      )}
      <p className="text-muted-foreground text-body-s">
        {recommended ? `${t("recommended")} · ${means}` : means}
      </p>
    </div>
  );
};

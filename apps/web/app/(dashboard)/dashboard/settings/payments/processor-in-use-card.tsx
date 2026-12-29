"use client";

import Link from "next/link";

import { useTranslations } from "next-intl";

import { Badge, Button } from "@louez/ui";

import { SettingsRow, SettingsSection } from "@/components/dashboard/settings-section";

import { ProcessorWarning } from "./processor-warning";
import { processorHref, processorLogo, type StoreProcessor } from "./util.payment-processors";

interface ProcessorInUseCardProps {
  processor: StoreProcessor;
  currency: string;
}

/** What opens the store's payments now, first on the page: its account, and what is wrong. */
export const ProcessorInUseCard = ({ processor, currency }: ProcessorInUseCardProps) => {
  const t = useTranslations("dashboard.settings.payments.processors");
  const { key, name, connection } = processor;

  return (
    <SettingsSection>
      <SettingsRow
        label={
          <span className="flex flex-wrap items-center gap-m">
            <span className="bg-background size-9 shrink-0 overflow-hidden corner-m edge-s">
              <img src={processorLogo(key)} alt="" className="size-full object-cover" />
            </span>
            <span className="text-body-l font-heavy">{name}</span>
            <Badge variant="progress">{t("inUse")}</Badge>
            {connection?.mode === "test" && <Badge variant="expired">{t("testMode")}</Badge>}
          </span>
        }
        description={t("inUseDescription", { name })}
        control={
          <div className="flex @md/section:justify-end">
            <Button variant="outline" render={<Link href={processorHref(key)} />}>
              {t("manage")}
            </Button>
          </div>
        }
      >
        <ProcessorWarning processor={processor} currency={currency} inUse />
      </SettingsRow>
    </SettingsSection>
  );
};

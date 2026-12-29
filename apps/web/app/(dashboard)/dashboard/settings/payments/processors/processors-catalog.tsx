"use client";

import { useState } from "react";

import { useLocale, useTranslations } from "next-intl";

import type { PaymentProcessorsView } from "@louez/api/contracts/payment-processors";
import type { PaymentInstructions } from "@louez/types";
import { cn } from "@louez/utils";

import {
  CATALOG_GRID_CLASS,
  CatalogRequestTile,
  CatalogTile,
} from "@/components/dashboard/catalog-tile";

import { RequestIntegrationDialog } from "../../integrations/components/request-integration-dialog";
import { DirectPaymentTile } from "../direct-payment-tile";
import { ProcessorTile } from "../processor-tile";
import { countriesOf, processorLogo, sortProcessors } from "../util.payment-processors";

interface ProcessorsCatalogProps {
  view: PaymentProcessorsView;
  instructions: PaymentInstructions | null;
  /** Someone at Louez reads the requests for another processor. */
  canRequest: boolean;
}

const HEADING_CLASS = "text-muted-foreground text-body-s font-medium";

export const ProcessorsCatalog = ({ view, instructions, canRequest }: ProcessorsCatalogProps) => {
  const t = useTranslations("dashboard.settings.payments.processors");
  const locale = useLocale();
  const [requestOpen, setRequestOpen] = useState(false);
  const { inUse, forStore, elsewhere } = sortProcessors(view);

  return (
    <div className="@container/catalog min-w-0 space-y-xl">
      <section className="space-y-m">
        <h3 className={HEADING_CLASS}>{t("forStore")}</h3>
        {!inUse && forStore.length === 0 && (
          <p className="text-muted-foreground text-body-m">{t("none")}</p>
        )}
        <div className={CATALOG_GRID_CLASS}>
          {inUse && <ProcessorTile processor={inUse} inUse showStage />}
          {forStore.map((processor) => (
            <ProcessorTile key={processor.key} processor={processor} showStage />
          ))}
          <DirectPaymentTile instructions={instructions} />
          {canRequest && (
            <CatalogRequestTile
              name={t("request")}
              description={t("requestDescription")}
              onClick={() => setRequestOpen(true)}
            />
          )}
        </div>
      </section>

      {elsewhere.length > 0 && (
        <section className="space-y-m">
          <h3 className={HEADING_CLASS}>{t("elsewhere")}</h3>
          <div className={cn(CATALOG_GRID_CLASS, "gap-y-l")}>
            {elsewhere.map(({ key, name, opensInCountry }) => (
              <CatalogTile
                key={key}
                logo={processorLogo(key)}
                logoFill
                name={name}
                description={
                  opensInCountry
                    ? t("currency", { name, currency: view.currency })
                    : countriesOf(key, locale)
                }
              />
            ))}
          </div>
        </section>
      )}

      <RequestIntegrationDialog open={requestOpen} onOpenChange={setRequestOpen} />
    </div>
  );
};

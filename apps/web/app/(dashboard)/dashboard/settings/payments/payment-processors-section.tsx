"use client";

import { useState } from "react";

import { useTranslations } from "next-intl";

import type { PaymentProcessorsView } from "@louez/api/contracts/payment-processors";
import { Alert, AlertDescription, Button } from "@louez/ui";
import { WarningIcon } from "@louez/ui/icons";

import { SettingsRow, SettingsSection } from "@/components/dashboard/settings-section";

import { RequestIntegrationDialog } from "../integrations/components/request-integration-dialog";
import { ConnectProcessorDialog } from "./connect-processor-dialog";
import { PaymentProcessorRow } from "./payment-processor-row";
import { type OfferedProcessor, offeredProcessors } from "./util.payment-processors";

interface PaymentProcessorsSectionProps {
  view: PaymentProcessorsView;
  /** Louez has its own Stripe integration: these are the alternatives to it. */
  besideStripe: boolean;
  /** The online store's address, for a processor that only serves the sites it knows. */
  storeUrl: string;
  /** Louez's commission exists on this instance, and is then billed at the month end. */
  billed: boolean;
  /** Someone at Louez reads the requests for another processor. */
  canRequest: boolean;
}

/**
 * The processors the store can open its payments with, on its own account there: the ones
 * that charge its currency, for businesses of its country, and any it already connected.
 */
export const PaymentProcessorsSection = ({
  view,
  besideStripe,
  storeUrl,
  billed,
  canRequest,
}: PaymentProcessorsSectionProps) => {
  const t = useTranslations("dashboard.settings.payments.processors");
  const [connecting, setConnecting] = useState<OfferedProcessor | null>(null);
  const [requestOpen, setRequestOpen] = useState(false);
  const processors = offeredProcessors(view);

  return (
    <SettingsSection
      title={besideStripe ? t("title") : t("titleAlone")}
      description={t("description")}
    >
      {!view.canConnect && (
        <Alert variant="warning">
          <WarningIcon />
          <AlertDescription>{t("notConfigured")}</AlertDescription>
        </Alert>
      )}

      {processors.map((processor) => (
        <PaymentProcessorRow
          key={processor.key}
          processor={processor}
          currency={view.currency}
          inUse={view.chosen === processor.key}
          canConnect={view.canConnect}
          onConnect={() => setConnecting(processor)}
        />
      ))}

      {canRequest && (
        <SettingsRow
          label={t("request")}
          description={processors.length === 0 ? t("none") : t("requestDescription")}
          control={
            <Button variant="outline" className="w-full" onClick={() => setRequestOpen(true)}>
              {t("requestAction")}
            </Button>
          }
        />
      )}

      <ConnectProcessorDialog
        processor={connecting}
        storeUrl={storeUrl}
        billed={billed}
        onClose={() => setConnecting(null)}
      />
      <RequestIntegrationDialog open={requestOpen} onOpenChange={setRequestOpen} />
    </SettingsSection>
  );
};

"use client";

import { useState } from "react";

import { useTranslations } from "next-intl";

import { PROCESSOR_MANIFESTS } from "@louez/payments/manifests";
import { Alert, AlertDescription } from "@louez/ui";
import { WarningIcon } from "@louez/ui/icons";

import { SettingsSection } from "@/components/dashboard/settings-section";

import { ProcessorWarning } from "../../processor-warning";
import type { StoreProcessor } from "../../util.payment-processors";
import { ProcessorAccount } from "./processor-account";
import { ProcessorSteps } from "./processor-steps";

interface ProcessorPanelProps {
  processor: StoreProcessor;
  inUse: boolean;
  currency: string;
  /** This Louez can keep a key. */
  canConnect: boolean;
  /** The online store's address, for a processor that only serves the sites it knows. */
  storeUrl: string;
  /** Louez's commission exists on this instance, and is then billed at the month end. */
  billed: boolean;
}

/**
 * The account once connected, the steps before it or to replace its key, and what the store
 * does differently there than with Louez's own Stripe: said before, not after.
 */
export const ProcessorPanel = ({
  processor,
  inUse,
  currency,
  canConnect,
  storeUrl,
  billed,
}: ProcessorPanelProps) => {
  const t = useTranslations("dashboard.settings.payments.processors");
  const [isReplacing, setIsReplacing] = useState(false);
  const { key, name, connection, chargesCurrency } = processor;
  const changes = [
    t("setup.changes.refunds", { name }),
    t(`setup.changes.deposit.${PROCESSOR_MANIFESTS[key].deposit}`, { name }),
    ...(billed ? [t("setup.changes.commission")] : []),
  ];

  return (
    <>
      {!canConnect && (
        <Alert variant="warning">
          <WarningIcon />
          <AlertDescription>{t("notConfigured")}</AlertDescription>
        </Alert>
      )}

      {connection ? (
        <ProcessorAccount
          processor={processor}
          connection={connection}
          inUse={inUse}
          currency={currency}
          onReplaceKey={() => setIsReplacing(true)}
        />
      ) : (
        <ProcessorWarning processor={processor} currency={currency} inUse={false} />
      )}

      {(!connection || isReplacing) && (
        <ProcessorSteps
          processor={processor}
          storeUrl={storeUrl}
          disabled={!canConnect || !chargesCurrency}
          onDone={() => setIsReplacing(false)}
        />
      )}

      <SettingsSection title={t("setup.changes.title", { name })}>
        <ul className="text-muted-foreground list-disc space-y-xs pl-xl text-body-m">
          {changes.map((change) => (
            <li key={change}>{change}</li>
          ))}
        </ul>
      </SettingsSection>
    </>
  );
};

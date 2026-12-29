"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";

import { useTranslations } from "next-intl";

import { PROCESSOR_MANIFESTS } from "@louez/payments/manifests";
import { Alert, AlertDescription } from "@louez/ui";
import { WarningIcon } from "@louez/ui/icons";

import { SettingsSection } from "@/components/dashboard/settings-section";

import { ProcessorWarning } from "../../processor-warning";
import type { ProcessorUse, StoreProcessor } from "../../util.payment-processors";
import { ProcessorAccount } from "./processor-account";
import { ProcessorSteps } from "./processor-steps";

interface ProcessorPanelProps {
  processor: StoreProcessor;
  /** What the store connects it for: its payments, or its deposits alone. */
  use: ProcessorUse;
  /** It takes them now. */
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
  use,
  inUse,
  currency,
  canConnect,
  storeUrl,
  billed,
}: ProcessorPanelProps) => {
  const t = useTranslations("dashboard.settings.payments.processors");
  const router = useRouter();
  const [isReplacing, setIsReplacing] = useState(false);
  const { key, name, connection, chargesCurrency } = processor;
  const { deposit, depositOnly } = PROCESSOR_MANIFESTS[key];
  const forDeposits = use === "deposits";
  const changes = [
    ...(forDeposits ? [] : [t("setup.changes.refunds", { name })]),
    t(`setup.changes.deposit.${deposit}`, { name }),
    ...(depositOnly ? [t("setup.changes.checks", { name })] : []),
    ...(billed && !forDeposits ? [t("setup.changes.commission")] : []),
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
          use={use}
          inUse={inUse}
          currency={currency}
          onReplaceKey={() => setIsReplacing(true)}
        />
      ) : (
        <ProcessorWarning processor={processor} currency={currency} use={use} inUse={false} />
      )}

      {(!connection || isReplacing) && (
        <SettingsSection>
          <ProcessorSteps
            processor={processor}
            use={use}
            storeUrl={storeUrl}
            disabled={!canConnect || !chargesCurrency}
            onDone={() => {
              setIsReplacing(false);
              router.refresh();
            }}
          />
        </SettingsSection>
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

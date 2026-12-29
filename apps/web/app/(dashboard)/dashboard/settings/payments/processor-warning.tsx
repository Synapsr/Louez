import { useTranslations } from "next-intl";

import { Alert, AlertDescription } from "@louez/ui";
import { WarningIcon } from "@louez/ui/icons";

import type { ProcessorUse, StoreProcessor } from "./util.payment-processors";

interface ProcessorWarningProps {
  processor: StoreProcessor;
  currency: string;
  use?: ProcessorUse;
  inUse: boolean;
}

/** Why customers cannot pay there, or do not really. Nothing when all is well. */
export const ProcessorWarning = ({
  processor: { name, connection, chargesCurrency },
  currency,
  use = "payments",
  inUse,
}: ProcessorWarningProps) => {
  const t = useTranslations("dashboard.settings.payments.processors");
  const forDeposits = use === "deposits";
  const warning = connection?.refused
    ? t(forDeposits ? "deposits.refused" : "refused", { name })
    : !chargesCurrency
      ? t("currency", { name, currency })
      : connection?.pageRefused
        ? t("pageRefused", { name })
        : connection?.mode === "test" && inUse
          ? t(forDeposits ? "deposits.testModeWarning" : "testModeWarning")
          : null;
  if (!warning) return null;

  return (
    <Alert variant="warning">
      <WarningIcon />
      <AlertDescription>{warning}</AlertDescription>
    </Alert>
  );
};

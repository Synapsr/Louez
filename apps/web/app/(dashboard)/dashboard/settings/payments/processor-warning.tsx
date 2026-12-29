import { useTranslations } from "next-intl";

import { Alert, AlertDescription } from "@louez/ui";
import { WarningIcon } from "@louez/ui/icons";

import type { StoreProcessor } from "./util.payment-processors";

interface ProcessorWarningProps {
  processor: StoreProcessor;
  currency: string;
  inUse: boolean;
}

/** Why customers cannot pay there, or do not really. Nothing when all is well. */
export const ProcessorWarning = ({
  processor: { name, connection, chargesCurrency },
  currency,
  inUse,
}: ProcessorWarningProps) => {
  const t = useTranslations("dashboard.settings.payments.processors");
  const warning = connection?.refused
    ? t("refused", { name })
    : !chargesCurrency
      ? t("currency", { name, currency })
      : connection?.mode === "test" && inUse
        ? t("testModeWarning")
        : null;
  if (!warning) return null;

  return (
    <Alert variant="warning">
      <WarningIcon />
      <AlertDescription>{warning}</AlertDescription>
    </Alert>
  );
};

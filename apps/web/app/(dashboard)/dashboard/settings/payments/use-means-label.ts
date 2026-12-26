import { useTranslations } from "next-intl";

import { meansIn, PROCESSOR_MANIFESTS, type ProcessorKey } from "@louez/payments/manifests";

/**
 * What the customers of a store that prices in `currency` pay with on a processor's page:
 * `Carte, iDEAL, Bancontact, PayPal`.
 */
export const useMeansLabel = (currency: string) => {
  const t = useTranslations("dashboard.settings.payments.processors.means");
  return (key: ProcessorKey): string =>
    meansIn(PROCESSOR_MANIFESTS[key], currency)
      .map((mean) => (typeof mean === "string" ? t(mean) : mean.brand))
      .join(", ");
};

import { useTranslations } from "next-intl";

import { PROCESSOR_MANIFESTS, type ProcessorKey } from "@louez/payments/manifests";

/** What customers pay with on a processor's page: `Carte, iDEAL, Bancontact, PayPal`. */
export const useMeansLabel = () => {
  const t = useTranslations("dashboard.settings.payments.processors.means");
  return (key: ProcessorKey): string =>
    PROCESSOR_MANIFESTS[key].means
      .map((mean) => (typeof mean === "string" ? t(mean) : mean.brand))
      .join(", ");
};

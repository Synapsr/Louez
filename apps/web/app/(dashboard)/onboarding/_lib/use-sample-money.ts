import { useFormatter } from "next-intl";

import { useOnboardingPreview } from "./preview-context";
import { getSampleAmount } from "./util.sample-amount";

/** Writes the made-up amounts of the illustrations, given in euros, in the store's currency. */
export const useSampleMoney = () => {
  const format = useFormatter();
  const { preview } = useOnboardingPreview();

  return (euros: number) =>
    format.number(getSampleAmount(euros, preview.currency), {
      style: "currency",
      currency: preview.currency,
      maximumFractionDigits: 0,
    });
};

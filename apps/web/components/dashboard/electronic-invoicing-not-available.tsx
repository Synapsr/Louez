import { getTranslations } from "next-intl/server";

import { HomeEmptyState } from "@/components/dashboard/home/home-empty-state";

import { RequestElectronicInvoicingButton } from "./request-electronic-invoicing-button";

/**
 * Electronic invoicing is not open for this store yet (it opens store by
 * store): the dashboard's empty state, the invoices' line drawing, and the
 * one thing to do, asking the team for it.
 */
export const ElectronicInvoicingNotAvailable = async () => {
  const t = await getTranslations("dashboard.electronicInvoicingUnavailable");

  return (
    <HomeEmptyState
      illustration="invoices"
      title={t("title")}
      description={t("description")}
      action={<RequestElectronicInvoicingButton />}
    />
  );
};

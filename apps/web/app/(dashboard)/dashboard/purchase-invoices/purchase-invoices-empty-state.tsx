import Link from "next/link";

import { getTranslations } from "next-intl/server";

import { Button } from "@louez/ui";

import { HomeEmptyState } from "@/components/dashboard/home/home-empty-state";

/**
 * Connected, but nothing has arrived yet — reception is passive, so say so:
 * the dashboard's empty state (the invoices' line drawing), no card.
 */
export const PurchaseInvoicesEmptyState = async () => {
  const t = await getTranslations("dashboard.purchaseInvoices.empty");

  return (
    <HomeEmptyState
      illustration="invoices"
      title={t("title")}
      description={t("description")}
      action={
        <Button variant="outline" render={<Link href="/dashboard/settings/invoicing" />}>
          {t("settingsAction")}
        </Button>
      }
    />
  );
};

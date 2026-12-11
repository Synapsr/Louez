import Link from "next/link";

import { getTranslations } from "next-intl/server";

import { Button, Card } from "@louez/ui";
import { FileTextIcon } from "@louez/ui/icons";

import { DashboardEmptyState } from "@/components/dashboard/shared/dashboard-empty-state";

/** Connected, but nothing has arrived yet — reception is passive, so say so. */
export const PurchaseInvoicesEmptyState = async () => {
  const t = await getTranslations("dashboard.purchaseInvoices.empty");

  return (
    <Card>
      <DashboardEmptyState
        icon={FileTextIcon}
        title={t("title")}
        description={t("description")}
        action={
          <Button variant="outline" render={<Link href="/dashboard/settings/invoicing" />}>
            {t("settingsAction")}
          </Button>
        }
      />
    </Card>
  );
};

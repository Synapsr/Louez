"use client";

import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";
import { BillingLineIcon, CustomersLineIcon, VisibilityLineIcon } from "@louez/ui/icons";

import { DashboardPageEmptyState } from "@/components/dashboard/shared/dashboard-page-empty-state";

interface PartnersEmptyStateProps {
  canManage: boolean;
  onAdd: () => void;
}

/**
 * Before the first partner: the app's page empty state, straight on the page
 * (no frame) — the glass
 * illustration (the people who recommend you, the link, what you owe them),
 * what partners are for in one paragraph, and the button to add one.
 */
export const PartnersEmptyState = ({ canManage, onAdd }: PartnersEmptyStateProps) => {
  const t = useTranslations("dashboard.partners");

  return (
    <DashboardPageEmptyState
      actions={
        <Button disabled={!canManage} onClick={onAdd} size="lg">
          <Plus />
          {t("add")}
        </Button>
      }
      description={t("empty.description")}
      icon={CustomersLineIcon}
      title={t("empty.title")}
    />
  );
};

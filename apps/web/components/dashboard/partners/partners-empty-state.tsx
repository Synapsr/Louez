"use client";

import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";

import { HomeEmptyState } from "@/components/dashboard/home/home-empty-state";

import { PartnersHowItWorks } from "./partners-how-it-works";

interface PartnersEmptyStateProps {
  canManage: boolean;
  onAdd: () => void;
}

/**
 * Before the first partner: the dashboard's empty state (the partner, the
 * bookings its link brings, what the store owes it, as a line drawing), what
 * partners are for in one sentence and the button to add one; then how it
 * works, in three steps.
 */
export const PartnersEmptyState = ({ canManage, onAdd }: PartnersEmptyStateProps) => {
  const t = useTranslations("dashboard.partners");

  return (
    <div className="space-y-xxl">
      <HomeEmptyState
        illustration="partners"
        title={t("empty.title")}
        description={t("empty.description")}
        action={
          // The page's header carries no button yet: this one is the page's action.
          <Button disabled={!canManage} onClick={onAdd} touch>
            <Plus />
            {t("add")}
          </Button>
        }
      />
      <PartnersHowItWorks />
    </div>
  );
};

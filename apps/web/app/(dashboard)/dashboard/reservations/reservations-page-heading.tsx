"use client";
import type { ReactNode } from "react";
import { useTranslations } from "next-intl";

import {
  PageHeader,
  PageHeaderActions,
  PageHeaderContent,
  PageHeaderDescription,
  PageHeaderTitle,
} from "@louez/ui/components/page-header";

export const ReservationsPageHeading = ({ actions }: { actions: ReactNode }) => {
  const t = useTranslations("dashboard.reservations");
  // Side by side from lg only: on a tablet the title, the view switcher and
  // the export button shared one row and the export button fell alone
  // under the switcher; stacked, the actions keep one row under the title.
  return (
    <PageHeader className="flex-col flex-nowrap items-stretch gap-xl lg:flex-row lg:items-center">
      <PageHeaderContent className="hidden sm:block">
        <PageHeaderTitle>{t("title")}</PageHeaderTitle>
        <PageHeaderDescription>{t("description")}</PageHeaderDescription>
      </PageHeaderContent>
      <PageHeaderActions className="shrink gap-xs sm:gap-m">{actions}</PageHeaderActions>
    </PageHeader>
  );
};

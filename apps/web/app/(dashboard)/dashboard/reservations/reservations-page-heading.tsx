"use client";
import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
export const ReservationsPageHeading = ({ actions }: { actions: ReactNode }) => {
  const t = useTranslations("dashboard.reservations");
  // Side by side from lg only: on a tablet the title, the view switcher and
  // the export button shared one row and the export button fell alone
  // under the switcher; stacked, the actions keep one row under the title.
  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
      <div className="hidden sm:block">
        <h1 className="text-2xl font-bold tracking-tight">{t("title")}</h1>
        <p className="text-muted-foreground">{t("description")}</p>
      </div>
      <div className="flex flex-wrap items-center gap-1 sm:gap-2">{actions}</div>
    </div>
  );
};

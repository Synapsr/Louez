"use client";

import { useTranslations } from "next-intl";

import { cn } from "@louez/utils";

/**
 * In place of a purchase inside the Louez app: one neutral line, with no link
 * and no word of where else it happens (App Store 3.1.1, 3.1.3(f)).
 */
export const PlanManagedOutsideNotice = ({ className }: { className?: string }) => {
  const t = useTranslations("nativeApp");
  return (
    <p className={cn("text-muted-foreground text-body-m", className)}>{t("planManagedOutside")}</p>
  );
};

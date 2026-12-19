"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { ArrowLeft, Printer } from "lucide-react";

import { Button } from "@louez/ui";

interface PreparationSheetToolbarProps {
  reservationId: string;
}

/** The screen's own controls, left off the printed page. */
export const PreparationSheetToolbar = ({ reservationId }: PreparationSheetToolbarProps) => {
  const t = useTranslations("dashboard.reservations.preparationSheet");

  return (
    <div className="mx-auto mb-l flex max-w-3xl items-center justify-between gap-l print:hidden">
      <Button variant="ghost" render={<Link href={`/dashboard/reservations/${reservationId}`} />}>
        <ArrowLeft className="size-4" />
        {t("back")}
      </Button>
      <Button onClick={() => window.print()}>
        <Printer className="size-4" />
        {t("print")}
      </Button>
    </div>
  );
};

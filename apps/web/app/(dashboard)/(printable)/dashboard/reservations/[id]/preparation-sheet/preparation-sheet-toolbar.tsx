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
    <div className="mx-auto mb-4 flex max-w-3xl items-center justify-between gap-3 print:hidden">
      <Button variant="ghost" render={<Link href={`/dashboard/reservations/${reservationId}`} />}>
        <ArrowLeft className="mr-2 h-4 w-4" />
        {t("back")}
      </Button>
      <Button onClick={() => window.print()}>
        <Printer className="mr-2 h-4 w-4" />
        {t("print")}
      </Button>
    </div>
  );
};

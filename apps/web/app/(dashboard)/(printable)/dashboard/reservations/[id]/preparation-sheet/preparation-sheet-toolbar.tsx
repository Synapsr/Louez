"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { ArrowLeft, Printer } from "lucide-react";

import { Button, toastManager } from "@louez/ui";

import { printDocument } from "@/lib/native/capabilities";

interface PreparationSheetToolbarProps {
  reservationId: string;
}

/** The screen's own controls, left off the printed page. */
export const PreparationSheetToolbar = ({ reservationId }: PreparationSheetToolbarProps) => {
  const t = useTranslations("dashboard.reservations.preparationSheet");
  const tErrors = useTranslations("errors");

  const print = () =>
    printDocument({ title: document.title }).catch(() =>
      toastManager.add({ title: tErrors("generic"), type: "error" }),
    );

  return (
    <div className="mx-auto mb-l flex max-w-3xl items-center justify-between gap-l print:hidden">
      <Button variant="ghost" render={<Link href={`/dashboard/reservations/${reservationId}`} />}>
        <ArrowLeft className="size-4" />
        {t("back")}
      </Button>
      {/* Inside the Louez app the phone prints a copy of the sheet; elsewhere the browser's dialog. */}
      <Button onClick={() => void print()}>
        <Printer className="size-4" />
        {t("print")}
      </Button>
    </div>
  );
};

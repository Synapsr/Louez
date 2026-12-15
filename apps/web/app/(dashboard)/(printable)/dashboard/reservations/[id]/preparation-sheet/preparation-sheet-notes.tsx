"use client";

import { useTranslations } from "next-intl";

import type { PreparationSheetOutput } from "@louez/api/contracts/reservation-preparation-sheet";

interface PreparationSheetNotesProps {
  notes: PreparationSheetOutput["notes"];
}

/** The team's notes and the customer's, told apart: only the first are the team's own words. */
export const PreparationSheetNotes = ({ notes }: PreparationSheetNotesProps) => {
  const t = useTranslations("dashboard.reservations.preparationSheet");
  const entries = [
    { key: "internal", label: t("internalNotes"), text: notes.internal?.trim() },
    { key: "customer", label: t("customerNotes"), text: notes.customer?.trim() },
  ].filter((entry) => Boolean(entry.text));
  if (entries.length === 0) return null;

  return (
    <section className="mt-xl space-y-m break-inside-avoid">
      <h2 className="sr-only">{t("notes")}</h2>
      {entries.map((entry) => (
        <div key={entry.key} className="corner-l bg-muted p-l text-body-m">
          <p className="text-body-s font-medium text-muted-foreground">{entry.label}</p>
          <p className="mt-xxs break-words whitespace-pre-wrap">{entry.text}</p>
        </div>
      ))}
    </section>
  );
};

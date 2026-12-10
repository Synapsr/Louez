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
    <section className="border-t py-5 break-inside-avoid">
      <h2 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        {t("notes")}
      </h2>
      <dl className="mt-2 space-y-3 text-sm">
        {entries.map((entry) => (
          <div key={entry.key} className="rounded-lg border p-3">
            <dt className="font-medium">{entry.label}</dt>
            <dd className="mt-1 break-words whitespace-pre-wrap">{entry.text}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
};

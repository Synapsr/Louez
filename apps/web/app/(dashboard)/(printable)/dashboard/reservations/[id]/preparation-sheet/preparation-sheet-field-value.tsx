"use client";

import { useFormatter, useTranslations } from "next-intl";

import type { PreparationFieldValue } from "@louez/api/contracts/reservation-preparation-sheet";
import { formatIdentityValue } from "@louez/validations";

import { parseCivilDate } from "./util.preparation-sheet";

interface PreparationSheetFieldValueProps {
  field: PreparationFieldValue;
}

/** One custom field as it reads on paper: its label, then its value, or a blank to fill in. */
export const PreparationSheetFieldValue = ({ field }: PreparationSheetFieldValueProps) => {
  const t = useTranslations("dashboard.reservations.preparationSheet");
  const tCommon = useTranslations("common");
  const format = useFormatter();
  const { value } = field;

  const display = (() => {
    if (value === null) return null;
    if (field.type === "checkbox") return value === "true" ? tCommon("yes") : tCommon("no");
    if (field.type === "date") {
      // A calendar day, not an instant: read in UTC, it is the same day in every time zone.
      const day = parseCivilDate(value);
      return day ? format.dateTime(day, { dateStyle: "long", timeZone: "UTC" }) : value;
    }
    if (field.type === "number" && Number.isFinite(Number(value))) {
      return format.number(Number(value));
    }
    return field.format ? formatIdentityValue(field.format, value) : value;
  })();

  return (
    <div className="flex min-w-0 flex-wrap items-baseline gap-x-1.5">
      <dt className="text-muted-foreground">{field.label}</dt>
      <dd className="min-w-0 font-medium break-words whitespace-pre-wrap">
        {display === null ? (
          <span className="font-normal italic text-muted-foreground">{t("toComplete")}</span>
        ) : field.unit ? (
          `${display} ${field.unit}`
        ) : (
          display
        )}
      </dd>
    </div>
  );
};

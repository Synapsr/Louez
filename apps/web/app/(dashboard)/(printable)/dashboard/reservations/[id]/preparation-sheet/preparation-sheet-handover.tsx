"use client";

import { useTranslations } from "next-intl";

import type { PreparationHandoverLeg } from "@louez/api/contracts/reservation-preparation-sheet";

import { useFormatLocale } from "@/hooks/use-format-locale";
import { formatStoreDate } from "@/lib/utils/store-date";

import { formatHandoverPlace } from "./util.preparation-sheet";

interface PreparationSheetHandoverProps {
  kind: "outbound" | "return";
  date: Date;
  leg: PreparationHandoverLeg;
  /** The store's time zone, in which the team reads the dates. */
  timezone: string;
}

/** When and where the goods go out, or come back: one cell of the sheet's top strip. */
export const PreparationSheetHandover = ({
  kind,
  date,
  leg,
  timezone,
}: PreparationSheetHandoverProps) => {
  const t = useTranslations("dashboard.reservations.preparationSheet");
  const { intl: formatLocale } = useFormatLocale();
  const place = formatHandoverPlace(leg);
  const method =
    leg.method === "store" ? t("atStore") : kind === "outbound" ? t("delivered") : t("collected");

  return (
    <div className="min-w-0 p-l break-inside-avoid">
      <h2 className="text-body-s font-medium text-muted-foreground">
        {kind === "outbound" ? t("outbound") : t("return")}
      </h2>
      <p className="mt-xs font-medium">
        {formatStoreDate(date, timezone, "FULL_DATETIME", formatLocale)}
      </p>
      <p className="mt-xxs text-body-s">
        {method}
        {place ? <span className="text-muted-foreground"> · {place}</span> : null}
      </p>
    </div>
  );
};

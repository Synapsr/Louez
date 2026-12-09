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

/** When and where the goods go out, or come back. */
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
    <div className="rounded-lg border p-4 break-inside-avoid">
      <h2 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        {kind === "outbound" ? t("outbound") : t("return")}
      </h2>
      <p className="mt-1 text-base font-semibold">
        {formatStoreDate(date, timezone, "FULL_DATETIME", formatLocale)}
      </p>
      <p className="mt-1 text-sm">
        {method}
        {place ? <span className="text-muted-foreground"> · {place}</span> : null}
      </p>
    </div>
  );
};

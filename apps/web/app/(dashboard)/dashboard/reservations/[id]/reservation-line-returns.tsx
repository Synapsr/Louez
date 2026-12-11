"use client";

import { useTranslations } from "next-intl";

import type { ReservationReturn } from "@louez/api/contracts/reservations";
import { Badge, Button } from "@louez/ui";
import { cn } from "@louez/utils";

import { useFormatLocale } from "@/hooks/use-format-locale";
import { formatStoreDate } from "@/lib/utils/store-date";

interface ReservationLineReturnsProps {
  returns: readonly ReservationReturn[];
  storeTimezone?: string;
  /** Given while the reservation is ongoing: a return that stands can be undone. */
  onCancel?: (entry: ReservationReturn) => void;
}

/**
 * The partial returns of one line, oldest first: when, how many, which units,
 * those put into maintenance, and the ones undone, struck through.
 */
export const ReservationLineReturns = ({
  returns,
  storeTimezone,
  onCancel,
}: ReservationLineReturnsProps) => {
  const t = useTranslations("dashboard.reservations.partialReturn");
  const { intl: formatLocale } = useFormatLocale();
  if (returns.length === 0) return null;
  const at = (date: Date) => formatStoreDate(date, storeTimezone, "SHORT_DATETIME", formatLocale);

  // The items table scrolls sideways on a phone and its cells never wrap: each
  // return wraps on its own and stacks its button under the details, so
  // "Annuler le retour" stays in view at the start of the line.
  return (
    <ul className="mt-2 space-y-1.5 whitespace-normal" aria-label={t("returnsTitle")}>
      {returns.map((entry) => {
        const cancelled = entry.cancelledAt !== null;
        return (
          <li
            key={entry.id}
            className="bg-muted/40 flex flex-col items-start gap-x-3 gap-y-1 rounded-md px-2.5 py-1.5 text-xs sm:flex-row sm:items-center sm:justify-between"
            data-return-cancelled={cancelled || undefined}
          >
            <div className="min-w-0 space-y-0.5">
              <p className={cn("font-medium", cancelled && "text-muted-foreground line-through")}>
                {t("returnedOn", { quantity: entry.quantity, date: at(entry.returnedAt) })}
              </p>
              {entry.units.length > 0 && (
                <p className="text-muted-foreground flex flex-wrap items-center gap-1">
                  {entry.units.map((unit) => (
                    <span
                      key={`${unit.productUnitId ?? ""}${unit.identifier}`}
                      className="inline-flex items-center gap-1"
                    >
                      <span className="font-mono">{unit.identifier}</span>
                      {unit.downtimeId && (
                        <Badge variant="warning" className="h-4 px-1.5 py-0 text-[10px]">
                          {t("maintenance")}
                        </Badge>
                      )}
                    </span>
                  ))}
                </p>
              )}
              {entry.cancelledAt && (
                <p className="text-muted-foreground">
                  {t("cancelledOn", { date: at(entry.cancelledAt) })}
                </p>
              )}
            </div>
            {!cancelled && onCancel && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-muted-foreground hover:text-destructive h-8 shrink-0"
                onClick={() => onCancel(entry)}
              >
                {t("cancelReturn")}
              </Button>
            )}
          </li>
        );
      })}
    </ul>
  );
};

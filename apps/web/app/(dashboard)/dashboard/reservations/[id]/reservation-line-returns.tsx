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
    <ul className="mt-m space-y-xs whitespace-normal" aria-label={t("returnsTitle")}>
      {returns.map((entry) => {
        const cancelled = entry.cancelledAt !== null;
        return (
          <li
            key={entry.id}
            className="flex flex-col items-start gap-x-l gap-y-xs corner-s bg-muted px-m py-s text-body-s sm:flex-row sm:items-center sm:justify-between"
            data-return-cancelled={cancelled || undefined}
          >
            <div className="min-w-0 space-y-xxs">
              <p className={cn("font-medium", cancelled && "text-muted-foreground line-through")}>
                {t("returnedOn", { quantity: entry.quantity, date: at(entry.returnedAt) })}
              </p>
              {entry.units.length > 0 && (
                <p className="flex flex-wrap items-center gap-xs text-muted-foreground">
                  {entry.units.map((unit) => (
                    <span
                      key={`${unit.productUnitId ?? ""}${unit.identifier}`}
                      className="inline-flex items-center gap-xs"
                    >
                      <span className="font-mono">{unit.identifier}</span>
                      {unit.downtimeId && (
                        <Badge variant="warning" size="xs">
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
                variant="destructive-ghost"
                size="sm"
                className="shrink-0"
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

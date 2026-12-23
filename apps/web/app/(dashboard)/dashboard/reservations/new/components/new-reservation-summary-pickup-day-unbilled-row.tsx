"use client";

import { Plus, X } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";
import type { BilledWindow } from "@louez/utils";

import { useFormatLocale } from "@/hooks/use-format-locale";
import { formatStoreDate } from "@/lib/utils/store-date";

import { AmountActionSlot } from "./new-reservation-summary-amount-row";

export interface PickupDayUnbilledSummaryControl {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  /** The days billed with the pickup day left out; null when that changes nothing. */
  billedWindow: BilledWindow | null;
  timezone: string | undefined;
  /** What the store's rule would decide for these dates, when it is not what is set. */
  hint?: string | null;
}

interface NewReservationSummaryPickupDayUnbilledRowProps extends PickupDayUnbilledSummaryControl {
  /** Keeps the amounts' action slot, so the × falls in the summary's column of actions. */
  inAmountColumn?: boolean;
}

/**
 * "Don't bill the pickup day", in the summary right under the subtotal it
 * changes: off, a quiet link as the discount's; on, the days billed and a ×
 * that bills the pickup day again. The store's rule is only ever said.
 */
export const NewReservationSummaryPickupDayUnbilledRow = ({
  checked,
  onCheckedChange,
  billedWindow,
  timezone,
  hint,
  inAmountColumn = false,
}: NewReservationSummaryPickupDayUnbilledRowProps) => {
  const t = useTranslations("dashboard.reservations.manualForm");
  const { intl: locale } = useFormatLocale();
  const hintLine = hint ? <p className="text-warning-ink text-body-s">{hint}</p> : null;

  if (!checked) {
    return (
      <div data-attr="reservation-pickup-day-unbilled">
        <Button
          type="button"
          variant="ghost"
          touch
          className="text-primary hover:text-primary -ml-l h-8 text-body-m"
          onClick={() => onCheckedChange(true)}
        >
          <Plus data-slot="icon" className="size-4" />
          {t("pickupDayUnbilled")}
        </Button>
        {hintLine}
      </div>
    );
  }

  const removeButton = (
    <Button
      type="button"
      variant="ghost"
      size="icon-xs"
      touch
      className="text-muted-foreground hover:text-destructive"
      aria-label={t("pickupDayUnbilledRemove")}
      onClick={() => onCheckedChange(false)}
    >
      <X className="size-3.5" />
    </Button>
  );

  return (
    <div className="space-y-xxs" data-attr="reservation-pickup-day-unbilled">
      <div className="flex min-h-8 items-center gap-m">
        <span className="text-muted-foreground min-w-0 flex-1">{t("pickupDayUnbilledActive")}</span>
        {inAmountColumn ? <AmountActionSlot>{removeButton}</AmountActionSlot> : removeButton}
      </div>
      {billedWindow ? (
        <p className="text-muted-foreground text-body-s">
          {t("pickupDayUnbilledBilled", {
            start: formatStoreDate(billedWindow.start, timezone, "WEEKDAY_DATE", locale),
            // The window ends at midnight after the return day: its last instant is that day.
            end: formatStoreDate(
              new Date(billedWindow.end.getTime() - 1),
              timezone,
              "WEEKDAY_DATE",
              locale,
            ),
            days: billedWindow.days,
          })}
        </p>
      ) : null}
      {hintLine}
    </div>
  );
};

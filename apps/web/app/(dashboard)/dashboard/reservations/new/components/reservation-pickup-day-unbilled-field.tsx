"use client";

import { useTranslations } from "next-intl";

import { Label, Switch } from "@louez/ui";
import type { BilledWindow } from "@louez/utils";

import { useFormatLocale } from "@/hooks/use-format-locale";
import { formatStoreDate } from "@/lib/utils/store-date";

const SWITCH_ID = "reservation-pickup-day-unbilled";

interface ReservationPickupDayUnbilledFieldProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  /** The days billed with the pickup day left out; null when that changes nothing. */
  billedWindow: BilledWindow | null;
  timezone: string | undefined;
  /** What the store's rule would decide for these dates, when it is not what is set. */
  hint?: string | null;
}

/**
 * "Don't bill the pickup day", under a reservation's dates, at creation and
 * when editing it. Once on, the days billed are said: from the day after
 * pickup through the return day.
 */
export function ReservationPickupDayUnbilledField({
  checked,
  onCheckedChange,
  billedWindow,
  timezone,
  hint,
}: ReservationPickupDayUnbilledFieldProps) {
  const t = useTranslations("dashboard.reservations.manualForm");
  const { intl: locale } = useFormatLocale();
  const labelId = `${SWITCH_ID}-label`;

  return (
    <div
      className="mt-xl flex items-start justify-between gap-xl corner-m edge-s p-l"
      data-attr="reservation-pickup-day-unbilled"
    >
      <div className="min-w-0 space-y-xxs">
        <Label id={labelId} htmlFor={SWITCH_ID} className="text-body-m">
          {t("pickupDayUnbilled")}
        </Label>
        {checked && billedWindow ? (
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
        {hint ? <p className="text-warning-ink text-body-s">{hint}</p> : null}
      </div>
      <Switch
        className="shrink-0"
        id={SWITCH_ID}
        aria-labelledby={labelId}
        checked={checked}
        onCheckedChange={(next) => onCheckedChange(next)}
      />
    </div>
  );
}

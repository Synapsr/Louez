"use client";

import type { ReactNode } from "react";

import { useTranslations } from "next-intl";

import { Button } from "@louez/ui";

import type { ReservationQuickDuration } from "../hooks/use-reservation-form-analytics";

/** The lengths a click sets under the dates, in minutes from the start. */
export const QUICK_DURATIONS: Array<{ id: ReservationQuickDuration; minutes: number }> = [
  { id: "half_day", minutes: 4 * 60 },
  { id: "one_day", minutes: 24 * 60 },
  { id: "two_days", minutes: 2 * 24 * 60 },
  { id: "one_week", minutes: 7 * 24 * 60 },
];

/**
 * Where a quick length starts when no start is set: now plus the store's
 * advance notice, rounded up to the next half hour, so the chip never lands
 * inside the notice (12:30 with 2 h of notice gives 14:30).
 */
export function firstBookableHalfHour(advanceNoticeMinutes: number): Date {
  const halfHour = 30 * 60_000;
  const earliest = Date.now() + Math.max(0, advanceNoticeMinutes) * 60_000;
  // Half hours fall on the same instants in every offset of a whole or half hour.
  return new Date(Math.ceil(earliest / halfHour) * halfHour);
}

/** The quick length a period is exactly, or null. */
export function quickDurationOf(
  startDate: Date | undefined,
  endDate: Date | undefined,
): ReservationQuickDuration | null {
  if (!startDate || !endDate) return null;
  const length = endDate.getTime() - startDate.getTime();
  return QUICK_DURATIONS.find((chip) => length === chip.minutes * 60_000)?.id ?? null;
}

/** The end a quick length gives from a start. */
export function quickDurationEnd(startDate: Date, id: ReservationQuickDuration): Date {
  const chip = QUICK_DURATIONS.find((item) => item.id === id);
  return new Date(startDate.getTime() + (chip?.minutes ?? 0) * 60_000);
}

interface ReservationPeriodFieldsProps {
  /** The start field: each page binds its own picker (a form field, or plain state). */
  start: ReactNode;
  end: ReactNode;
  startDate: Date | undefined;
  endDate: Date | undefined;
  onQuickDuration: (id: ReservationQuickDuration) => void;
  /** The rental's length, said at the end of the quick lengths. */
  duration?: ReactNode;
  /** What the period calls for under it (an error, its warnings). */
  children?: ReactNode;
}

/**
 * A reservation's dates, alike at creation and when editing it: start and
 * end, then a length in one click (from the start, the end follows) and the
 * rental's length said at the end. No second picture of the dates.
 */
export function ReservationPeriodFields({
  start,
  end,
  startDate,
  endDate,
  onQuickDuration,
  duration,
  children,
}: ReservationPeriodFieldsProps) {
  const t = useTranslations("dashboard.reservations.manualForm");
  const active = quickDurationOf(startDate, endDate);

  return (
    <div data-attr="reservation-dates">
      <div className="grid gap-xxl sm:grid-cols-2">
        {start}
        {end}
      </div>
      <div className="mt-m flex flex-wrap items-center gap-s">
        {QUICK_DURATIONS.map((chip) => (
          <Button
            key={chip.id}
            type="button"
            size="sm"
            touch
            variant={active === chip.id ? "default" : "outline"}
            aria-pressed={active === chip.id}
            data-attr={`reservation-quick-duration-${chip.id}`}
            onClick={() => onQuickDuration(chip.id)}
          >
            {t(`quickDuration.${chip.id}`)}
          </Button>
        ))}
        {duration && (
          <span className="text-muted-foreground ms-auto flex flex-wrap items-center gap-x-s text-body-s tabular-nums">
            {duration}
          </span>
        )}
      </div>
      {children}
    </div>
  );
}

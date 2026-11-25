"use client";

import { useState } from "react";

import { format } from "date-fns";
import { formatInTimeZone } from "date-fns-tz";
import { CalendarClock, ChevronDown } from "lucide-react";
import { useTranslations } from "next-intl";

import type { ProductPromotion } from "@louez/types";
import { Button, Calendar, Label, Popover, PopoverPopup, PopoverTrigger } from "@louez/ui";
import { cn } from "@louez/utils";

import { useFormatLocale } from "@/hooks/use-format-locale";
import { usePricingNow } from "@/hooks/use-pricing-now";
import { promotionDayToDate } from "@/lib/utils/util.promotion-dates";

interface ProductPromotionDatesProps {
  promotion: ProductPromotion;
  timezone: string;
  disabled: boolean;
  invalid: boolean;
  onChange: (promotion: ProductPromotion) => void;
}

/**
 * When the offer runs, said in plain words: « Date de début : Immédiatement »
 * and « Date de fin : Sans date de fin » until a day is picked. Each field
 * opens a one-day calendar, and can go back to its default.
 */
export const ProductPromotionDates = ({
  promotion,
  timezone,
  disabled,
  invalid,
  onChange,
}: ProductPromotionDatesProps) => {
  const t = useTranslations("dashboard.products.form");
  const now = usePricingNow();
  const today = formatInTimeZone(now, timezone, "yyyy-MM-dd");
  const { startsOn, endsOn } = promotion;

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <PromotionDayField
        id="promotion-starts-on"
        label={t("seasonStartDate")}
        day={startsOn}
        defaultLabel={t("promotion.immediately")}
        today={today}
        // The offer cannot start after it ends.
        disabledDays={endsOn ? { after: promotionDayToDate(endsOn) } : undefined}
        disabled={disabled}
        invalid={invalid}
        onChange={(day) => onChange({ ...promotion, startsOn: day })}
      />
      <PromotionDayField
        id="promotion-ends-on"
        label={t("seasonEndDate")}
        day={endsOn}
        defaultLabel={t("promotion.noEnd")}
        today={today}
        // Opens where the offer starts, not on a month of greyed-out days.
        openOn={startsOn}
        // …nor end before it starts (or before today, when it starts now).
        disabledDays={{ before: promotionDayToDate(startsOn ?? today) }}
        disabled={disabled}
        invalid={invalid}
        onChange={(day) => onChange({ ...promotion, endsOn: day })}
      />
    </div>
  );
};

interface PromotionDayFieldProps {
  id: string;
  label: string;
  /** The picked day (`yyyy-MM-dd`), or null for the default. */
  day: string | null;
  /** What null means: « Immédiatement » or « Sans date de fin ». */
  defaultLabel: string;
  today: string;
  /** The month the calendar opens on when no day is picked (default: today's). */
  openOn?: string | null;
  disabledDays?: { before: Date } | { after: Date };
  disabled: boolean;
  invalid: boolean;
  onChange: (day: string | null) => void;
}

const PromotionDayField = ({
  id,
  label,
  day,
  defaultLabel,
  today,
  openOn,
  disabledDays,
  disabled,
  invalid,
  onChange,
}: PromotionDayFieldProps) => {
  const { dateFns: dateLocale } = useFormatLocale();
  const [open, setOpen] = useState(false);

  const pick = (next: string | null) => {
    onChange(next);
    setOpen(false);
  };

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          disabled={disabled}
          // Looks like the card's other pickers (« jour ▾ »): a field, not
          // an action, with the chevron at its end.
          render={
            <button
              id={id}
              type="button"
              aria-invalid={invalid || undefined}
              className="border-input bg-background text-foreground ring-ring/24 focus-visible:border-ring aria-invalid:border-destructive/36 dark:bg-input/32 relative inline-flex min-h-9 w-full items-center gap-2 rounded-lg border px-[calc(var(--spacing)*3_-_1px)] text-left text-base tabular-nums shadow-[0_1px_--theme(--color-black/4%)] outline-none transition-shadow focus-visible:ring-[3px] disabled:pointer-events-none disabled:opacity-64 max-sm:min-h-11 sm:text-sm [&_svg]:size-4 [&_svg]:shrink-0"
            />
          }
        >
          <CalendarClock className="text-muted-foreground" />
          <span className={cn("min-w-0 flex-1 truncate", !day && "text-muted-foreground")}>
            {day
              ? format(
                  promotionDayToDate(day),
                  day.slice(0, 4) === today.slice(0, 4) ? "EEE d MMMM" : "d MMMM yyyy",
                  { locale: dateLocale },
                )
              : defaultLabel}
          </span>
          <ChevronDown className="text-muted-foreground" />
        </PopoverTrigger>
        <PopoverPopup align="start" className="w-auto">
          {/* `w-min` pins the width to the calendar. */}
          <div className="flex w-min flex-col">
            <Calendar
              mode="single"
              selected={day ? promotionDayToDate(day) : undefined}
              onSelect={(date) => {
                if (date) pick(format(date, "yyyy-MM-dd"));
              }}
              defaultMonth={promotionDayToDate(day ?? openOn ?? today)}
              today={promotionDayToDate(today)}
              disabled={disabledDays}
              locale={dateLocale}
            />
            {day && (
              <div className="border-t px-2 pt-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="w-full"
                  onClick={() => pick(null)}
                >
                  {defaultLabel}
                </Button>
              </div>
            )}
          </div>
        </PopoverPopup>
      </Popover>
    </div>
  );
};

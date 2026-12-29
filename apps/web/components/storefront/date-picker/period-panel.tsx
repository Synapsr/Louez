"use client";

import {
  getVisibleSeasonalPricing,
  groupSeasonsByTone,
  type SeasonalCalendarPricing,
} from "@/lib/utils/util.storefront-seasonal-pricing";

import { useContext, useId } from "react";
import { addYears, startOfMonth, format } from "date-fns";
import { useTranslations } from "next-intl";

import { Calendar } from "@louez/ui";
import { FieldError } from "@louez/ui/components/field";
import { cn, findSeasonalPricingForDate } from "@louez/utils";

import { labelDayButton } from "react-day-picker";
import { useFormatMoney } from "@/hooks/use-format-money";
import { usePeriodLabel } from "@/hooks/use-period-label";
import {
  SEASON_DAY_CLASSES,
  SEASON_TONE_COUNT,
} from "@/components/storefront/ui/season-tone.constants";
import { SeasonalCalendarLegend } from "./seasonal-calendar-legend";
import { useFormatLocale } from "@/hooks/use-format-locale";

import type { RentalDateCoreState } from "./core/types";
import { PeriodInteractionContext } from "./period-interaction-context";
import { PeriodCalendarDayButton } from "./period-calendar-day-button";
import { TimeSelectField } from "./time-select-field";
import { useDayRefusalMessage } from "./use-day-refusal-message";
import { usePeriodIssueMessage } from "./use-period-issue-message";

export type PeriodPanelVariant = "sheet" | "popover";

interface PeriodPanelProps {
  core: RentalDateCoreState;
  seasonalPricing?: SeasonalCalendarPricing;
  variant: PeriodPanelVariant;
  /** Months side by side; by default two in the popover, one elsewhere. */
  months?: 1 | 2;
  className?: string;
  month?: Date;
  onMonthChange?: (month: Date) => void;
  isProductUnavailable?: (day: Date) => boolean;
}

/**
 * The editor body shared by every surface, laid out like the dashboard's
 * reservation picker: a range calendar with month and year
 * menus (two months side by side in the popover, one in the sheet), the
 * pickup and return times as two selects, one validation line. The field the
 * next tap fills stands out, and reaching for a time field hands the calendar
 * to its day; every tap counts, whatever is being checked. A tap on a day the
 * calendar refuses changes nothing and says why on that line, until the next
 * change of the period.
 */
export const PeriodPanel = ({
  core,
  seasonalPricing,
  variant,
  months,
  className,
  month,
  onMonthChange,
  isProductUnavailable,
}: PeriodPanelProps) => {
  const t = useTranslations("storefront.dateSelection");
  const ts = useTranslations("storefront.seasonalPricing");
  const formatMoney = useFormatMoney();
  const formatPeriod = usePeriodLabel();
  const { dateFns: dateLocale } = useFormatLocale();
  const issueMessage = usePeriodIssueMessage();
  const refusalMessage = useDayRefusalMessage();
  const fieldId = useId();
  const { autoFocus } = useContext(PeriodInteractionContext);

  const isPopover = variant === "popover";
  const { refusedTap } = core;
  // A refused tap speaks over the period's own issue, each one as a new line:
  // the same reason twice is announced twice.
  const line = refusedTap
    ? { key: `refused-${refusedTap.count}`, text: refusalMessage(refusedTap.refusal) }
    : { key: "issue", text: core.hasDates ? issueMessage(core.validation) : null };
  const closedMessage = t("businessHours.storeClosed");

  const visibleSeasonalPricing = getVisibleSeasonalPricing(
    seasonalPricing,
    month ?? core.startDate ?? core.minDate,
    months ?? (isPopover ? 2 : 1),
  );
  // One modifier per marker colour: a day carries its season's bar under the
  // date, so the selected range keeps the cell background to itself.
  const seasonTones = [...groupSeasonsByTone(seasonalPricing, SEASON_TONE_COUNT)];

  const calendar = (
    <div className={cn(!isPopover && "@container [&_[data-slot=calendar]]:w-full")}>
      <Calendar
        mode="range"
        numberOfMonths={months ?? (isPopover ? 2 : 1)}
        captionLayout="dropdown"
        startMonth={startOfMonth(core.minDate)}
        endMonth={addYears(core.minDate, 2)}
        selected={{ from: core.startDate, to: core.endDate }}
        // `onSelect` keeps the range controlled by `selected` (without it the
        // picker owns an internal copy and ignores our updates); the tapped
        // day, not the computed range, drives the core's tap logic.
        onSelect={(_range, day) => core.selectDay(day)}
        disabled={(day) => core.getDayRefusal(day, isProductUnavailable) !== null}
        onDisabledDayClick={(day) => core.refuseDay(day, isProductUnavailable)}
        modifiers={{
          unavailable: (day) => Boolean(isProductUnavailable?.(day)),
          ...Object.fromEntries(
            seasonTones.map(([tone, seasons]) => [
              `season${tone}`,
              (day: Date) =>
                Boolean(findSeasonalPricingForDate(seasons, format(day, "yyyy-MM-dd"))),
            ]),
          ),
        }}
        modifiersClassNames={{
          unavailable: "line-through decoration-2",
          ...Object.fromEntries(
            seasonTones.map(([tone]) => [`season${tone}`, SEASON_DAY_CLASSES[tone]]),
          ),
        }}
        labels={
          seasonalPricing
            ? {
                labelDayButton: (day, modifiers, options) => {
                  const season = findSeasonalPricingForDate(
                    seasonalPricing.seasons,
                    format(day, "yyyy-MM-dd"),
                  );
                  return `${labelDayButton(day, modifiers, options)}, ${season?.name ?? ts("baseSeason")}, ${formatMoney(season?.basePrice ?? seasonalPricing.basePrice)} / ${formatPeriod(seasonalPricing.periodMinutes)}`;
                },
              }
            : undefined
        }
        month={month}
        // The refused day is out of sight, or soon will be: its line goes.
        onMonthChange={(next) => {
          core.dismissRefusal();
          onMonthChange?.(next);
        }}
        defaultMonth={core.startDate ?? core.minDate}
        locale={dateLocale}
        formatters={{ formatMonthDropdown: (date) => format(date, "LLL", { locale: dateLocale }) }}
        density={variant === "sheet" ? "comfortable" : "default"}
        touchTarget={isPopover}
        autoFocus={autoFocus && isPopover}
        components={{ DayButton: PeriodCalendarDayButton }}
        // Keep all seven columns inside the sheet, including its horizontal padding.
        className={cn(!isPopover && "p-zero [--cell-size:min(--spacing(11),100cqi/7)]")}
      />
    </div>
  );

  const times = (
    <div
      className={cn(
        "grid grid-cols-2 gap-l",
        isPopover ? "items-center justify-between edge-t-s pt-l" : "items-start",
      )}
    >
      <TimeSelectField
        id={`${fieldId}-start`}
        label={t("startLabel")}
        slots={core.startTimeSlots}
        value={core.startTime}
        onSelect={core.setStartTime}
        emptyMessage={closedMessage}
        expected={core.expectedField === "start"}
        onActivate={() => core.openField("start")}
        layout={isPopover ? "inline" : "stacked"}
      />
      <TimeSelectField
        id={`${fieldId}-end`}
        label={t("endLabel")}
        slots={core.endTimeSlots}
        value={core.endTime}
        onSelect={core.setEndTime}
        emptyMessage={closedMessage}
        expected={core.expectedField === "end"}
        onActivate={() => core.openField("end")}
        layout={isPopover ? "inline" : "stacked"}
        className={cn(isPopover && "justify-self-end")}
      />
    </div>
  );

  return (
    <div className={cn("flex flex-col", isPopover ? "gap-l" : "gap-xl", className)}>
      {calendar}
      {visibleSeasonalPricing?.seasons.length ? (
        <SeasonalCalendarLegend pricing={visibleSeasonalPricing} />
      ) : null}
      <div>
        {times}
        {/* Always there, so a screen reader hears each new line; empty, it takes no room. */}
        <div role="status" aria-live="polite" aria-atomic="true">
          {line.text ? (
            <FieldError key={line.key} className={cn("text-body-s", isPopover ? "mt-l" : "mt-xl")}>
              {line.text}
            </FieldError>
          ) : null}
        </div>
      </div>
    </div>
  );
};

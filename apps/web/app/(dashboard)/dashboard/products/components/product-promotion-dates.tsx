"use client";

import { useEffect, useRef, useState } from "react";

import { format, isValid, parse } from "date-fns";
import { formatInTimeZone } from "date-fns-tz";
import { CalendarClock } from "lucide-react";
import { useTranslations } from "next-intl";

import type { ProductPromotion } from "@louez/types";
import {
  Button,
  Calendar,
  Drawer,
  DrawerHeader,
  DrawerPanel,
  DrawerPopup,
  DrawerTitle,
  Input,
  Label,
  Popover,
  PopoverPopup,
} from "@louez/ui";
import { useIsMobile } from "@louez/ui/hooks/use-mobile";
import { cn } from "@louez/utils";

import { useFormatLocale } from "@/hooks/use-format-locale";
import { usePricingNow } from "@/hooks/use-pricing-now";
import { promotionDayToDate } from "@/lib/utils/util.promotion-dates";

/** Which date of the offer the calendar sets next. */
export type PromotionEdge = "start" | "end";

const useToday = (timezone: string) => formatInTimeZone(usePricingNow(), timezone, "yyyy-MM-dd");

/** The reservation date picker's phone calendar: full width, comfortable cells. */
const SHEET_CALENDAR_PROPS = {
  className:
    "w-full p-0 [--cell-size:2.25rem] [&_td]:aspect-auto [&_td]:h-(--cell-size) [&_td_button]:aspect-auto [&_td_button]:h-(--cell-size)",
  classNames: { root: "w-full", month: "flex w-full flex-col gap-2", week: "mt-1 flex w-full" },
};

interface PeriodCalendarProps {
  promotion: ProductPromotion;
  timezone: string;
  edge: PromotionEdge;
  onEdgeChange: (edge: PromotionEdge) => void;
  onChange: (promotion: ProductPromotion) => void;
  onDone: () => void;
  /** In the phone's sheet: full width, and the two dates shown on top (the fields are behind it). */
  inSheet: boolean;
}

/**
 * The offer's period in one calendar: a first click sets the start, a second
 * the end, and it closes. The footer says what the next click does and offers
 * the default (« Immédiatement », « Sans date de fin »).
 */
const PeriodCalendar = ({
  promotion,
  timezone,
  edge,
  onEdgeChange,
  onChange,
  onDone,
  inSheet,
}: PeriodCalendarProps) => {
  const t = useTranslations("dashboard.products.form");
  const { dateFns: dateLocale } = useFormatLocale();
  const today = useToday(timezone);
  const { startsOn, endsOn } = promotion;

  const pick = (day: string) => {
    if (edge === "start") {
      // A start after the current end drops that end: it is picked next.
      onChange({ ...promotion, startsOn: day, endsOn: endsOn && endsOn < day ? null : endsOn });
      onEdgeChange("end");
      return;
    }
    onChange({ ...promotion, endsOn: day });
    onDone();
  };

  const short = (day: string) => format(promotionDayToDate(day), "d MMM", { locale: dateLocale });

  return (
    <div className={cn("flex flex-col gap-2", inSheet ? "w-full" : "w-min")}>
      {inSheet && (
        <div className="grid grid-cols-2 gap-1.5">
          {(["start", "end"] as const).map((marker) => (
            <button
              key={marker}
              type="button"
              aria-pressed={edge === marker}
              onClick={() => onEdgeChange(marker)}
              className={cn(
                "flex min-h-11 min-w-0 flex-col items-start gap-0.5 rounded-lg border px-2.5 py-1.5 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/24",
                edge === marker ? "border-primary bg-primary/5" : "border-input",
              )}
            >
              <span className="text-muted-foreground text-xs">
                {t(marker === "start" ? "seasonStartDate" : "seasonEndDate")}
              </span>
              <span className="w-full truncate text-sm font-medium tabular-nums">
                {marker === "start"
                  ? startsOn
                    ? short(startsOn)
                    : t("promotion.immediately")
                  : endsOn
                    ? short(endsOn)
                    : t("promotion.noEnd")}
              </span>
            </button>
          ))}
        </div>
      )}
      <Calendar
        mode="range"
        selected={{
          from: startsOn ? promotionDayToDate(startsOn) : undefined,
          to: endsOn ? promotionDayToDate(endsOn) : undefined,
        }}
        onSelect={(_, day) => pick(format(day, "yyyy-MM-dd"))}
        defaultMonth={promotionDayToDate(
          (edge === "end" ? (endsOn ?? startsOn) : startsOn) ?? today,
        )}
        // No day already gone (an offer starting then just starts now), and
        // no end before the start.
        disabled={{
          before: promotionDayToDate(
            edge === "end" && startsOn && startsOn > today ? startsOn : today,
          ),
        }}
        today={promotionDayToDate(today)}
        locale={dateLocale}
        {...(inSheet ? SHEET_CALENDAR_PROPS : {})}
      />
      <div className="flex min-h-8 items-center justify-between gap-3 border-t px-1 pt-2">
        <span className="text-muted-foreground text-xs">
          {t(edge === "start" ? "promotion.pickStart" : "promotion.pickEnd")}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="xs"
          className="shrink-0"
          onClick={() => {
            if (edge === "start") {
              onChange({ ...promotion, startsOn: null });
              onEdgeChange("end");
            } else {
              onChange({ ...promotion, endsOn: null });
              onDone();
            }
          }}
        >
          {t(edge === "start" ? "promotion.immediately" : "promotion.noEnd")}
        </Button>
      </div>
    </div>
  );
};

interface ProductPromotionDatesProps {
  promotion: ProductPromotion;
  timezone: string;
  disabled: boolean;
  invalid: boolean;
  onChange: (promotion: ProductPromotion) => void;
  /** The date the open calendar sets, or null when it is closed. */
  calendarEdge: PromotionEdge | null;
  onCalendarEdgeChange: (edge: PromotionEdge | null) => void;
}

/**
 * The offer's two dates as fields one can type in (« 25/11/2026 ») or fill
 * from the calendar, which opens under them so they stay in view: empty,
 * they read « Immédiatement » and « Sans date de fin ». On a phone the
 * calendar is a bottom sheet, as the reservation date picker.
 */
export const ProductPromotionDates = ({
  promotion,
  timezone,
  disabled,
  invalid,
  onChange,
  calendarEdge,
  onCalendarEdgeChange,
}: ProductPromotionDatesProps) => {
  const t = useTranslations("dashboard.products.form");
  const tPicker = useTranslations("common.dateTimePicker");
  const isMobile = useIsMobile();
  const rowRef = useRef<HTMLDivElement>(null);
  const today = useToday(timezone);
  const open = calendarEdge !== null;
  const close = () => onCalendarEdgeChange(null);

  // Low in the page the calendar would flip above the fields and cover the
  // price: bring the fields up first so it opens under them.
  useEffect(() => {
    if (open && !isMobile) rowRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [open, isMobile]);

  const calendar = (inSheet: boolean) => (
    <PeriodCalendar
      promotion={promotion}
      timezone={timezone}
      edge={calendarEdge ?? "start"}
      onEdgeChange={onCalendarEdgeChange}
      onChange={onChange}
      onDone={close}
      inSheet={inSheet}
    />
  );

  return (
    <>
      <div ref={rowRef} className="grid scroll-mt-24 gap-4 sm:grid-cols-2">
        <DateInput
          id="promotion-starts-on"
          label={t("seasonStartDate")}
          day={promotion.startsOn}
          placeholder={t("promotion.immediately")}
          calendarLabel={tPicker("chooseDate")}
          today={today}
          active={calendarEdge === "start"}
          disabled={disabled}
          invalid={invalid}
          onDayChange={(day) => onChange({ ...promotion, startsOn: day })}
          onOpenCalendar={() => onCalendarEdgeChange("start")}
        />
        <DateInput
          id="promotion-ends-on"
          label={t("seasonEndDate")}
          day={promotion.endsOn}
          placeholder={t("promotion.noEnd")}
          calendarLabel={tPicker("chooseDate")}
          today={today}
          active={calendarEdge === "end"}
          disabled={disabled}
          invalid={invalid}
          onDayChange={(day) => onChange({ ...promotion, endsOn: day })}
          onOpenCalendar={() => onCalendarEdgeChange("end")}
        />
      </div>

      {isMobile ? (
        <Drawer open={open} onOpenChange={(next) => !next && close()} position="bottom">
          <DrawerPopup showCloseButton>
            <DrawerHeader>
              <DrawerTitle>{tPicker("choosePeriod")}</DrawerTitle>
            </DrawerHeader>
            <DrawerPanel>{calendar(true)}</DrawerPanel>
          </DrawerPopup>
        </Drawer>
      ) : (
        <Popover open={open} onOpenChange={(next) => !next && close()}>
          {/* Under the two fields, so the dates being set stay in view. */}
          <PopoverPopup anchor={rowRef} side="bottom" align="start" className="w-auto">
            {calendar(false)}
          </PopoverPopup>
        </Popover>
      )}
    </>
  );
};

interface DateInputProps {
  id: string;
  label: string;
  /** The day (`yyyy-MM-dd`), or null for the default. */
  day: string | null;
  /** What an empty field means: « Immédiatement » or « Sans date de fin ». */
  placeholder: string;
  calendarLabel: string;
  today: string;
  /** The open calendar sets this date. */
  active: boolean;
  disabled: boolean;
  invalid: boolean;
  onDayChange: (day: string | null) => void;
  onOpenCalendar: () => void;
}

/** A date typed in the locale's short format (« 25/11/2026 »), with the calendar a click away. */
const DateInput = ({
  id,
  label,
  day,
  placeholder,
  calendarLabel,
  today,
  active,
  disabled,
  invalid,
  onDayChange,
  onOpenCalendar,
}: DateInputProps) => {
  const { dateFns: locale } = useFormatLocale();
  const shown = day ? format(promotionDayToDate(day), "P", { locale }) : "";
  // What is being typed; out of the field it shows the day as stored, so the
  // calendar and « Retirer les dates » read back at once.
  const [text, setText] = useState(shown);
  const [focused, setFocused] = useState(false);

  /** An empty field goes back to the default; an unreadable or past day is dropped. */
  const commit = () => {
    const value = text.trim();
    if (!value) {
      onDayChange(null);
      return;
    }
    const parsed = parse(value, "P", promotionDayToDate(today), { locale });
    const next = isValid(parsed) ? format(parsed, "yyyy-MM-dd") : null;
    // Unreadable or already gone: the field reads back the stored day.
    if (next && next >= today) onDayChange(next);
  };

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
        <Input
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={focused ? text : shown}
          placeholder={placeholder}
          disabled={disabled}
          aria-invalid={invalid}
          // The field the open calendar sets reads as focused.
          className={cn("pe-10 tabular-nums", active && "border-ring ring-[3px] ring-ring/24")}
          onFocus={() => {
            setText(shown);
            setFocused(true);
          }}
          onChange={(event) => setText(event.target.value)}
          onBlur={() => {
            setFocused(false);
            commit();
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              commit();
            }
          }}
        />
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={`${calendarLabel} · ${label}`}
          disabled={disabled}
          onClick={onOpenCalendar}
          className="text-muted-foreground absolute inset-y-0 end-1 my-auto"
        >
          <CalendarClock />
        </Button>
      </div>
    </div>
  );
};

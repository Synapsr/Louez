"use client";

import { useEffect, useRef, useState } from "react";

import { format, isValid, parse } from "date-fns";
import { formatInTimeZone } from "date-fns-tz";
import { CalendarClock, ChevronDown } from "lucide-react";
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

/** « 27 nov. », with the year only when it is not this one. */
const useFormatDay = (today: string) => {
  const { dateFns: locale } = useFormatLocale();
  return (day: string) =>
    format(promotionDayToDate(day), day.slice(0, 4) === today.slice(0, 4) ? "d MMM" : "d MMM yyyy", {
      locale,
    });
};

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
  /** In the phone's sheet: the calendar takes the sheet's width. */
  inSheet: boolean;
}

/**
 * The offer's period in one calendar: a first click sets the start, a second
 * the end, and it closes. The two markers on top say which date the next
 * click sets and what each one is now; the footer offers the default
 * (« Immédiatement », « Sans date de fin »).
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

  // The month shown follows a typed day, so the period stays in view.
  const [month, setMonth] = useState(() =>
    promotionDayToDate((edge === "end" ? (endsOn ?? startsOn) : startsOn) ?? today),
  );
  const endRef = useRef<HTMLInputElement>(null);

  /** A typed day: kept when readable and not gone (nor before the start, for the end). */
  const type = (marker: PromotionEdge, day: string | null) => {
    if (day) setMonth(promotionDayToDate(day));
    if (marker === "start") {
      onChange({ ...promotion, startsOn: day, endsOn: day && endsOn && endsOn < day ? null : endsOn });
    } else {
      onChange({ ...promotion, endsOn: day });
    }
  };

  return (
    // `w-min` pins the width to the calendar, so the texts wrap instead of resizing it.
    <div className={cn("flex flex-col gap-2", inSheet ? "w-full" : "w-min")}>
      {/* The two dates, typed by hand or set by the calendar below; the one
          in focus is the one the next calendar click sets. */}
      <div className="grid grid-cols-2 gap-1.5">
        <MarkerInput
          id="promotion-period-start"
          label={t("seasonStartDate")}
          day={startsOn}
          placeholder={t("promotion.immediately")}
          minDay={today}
          active={edge === "start"}
          onSelect={() => onEdgeChange("start")}
          onDayChange={(day) => type("start", day)}
          onEnter={() => {
            onEdgeChange("end");
            endRef.current?.focus();
          }}
        />
        <MarkerInput
          ref={endRef}
          id="promotion-period-end"
          label={t("seasonEndDate")}
          day={endsOn}
          placeholder={t("promotion.noEnd")}
          minDay={startsOn && startsOn > today ? startsOn : today}
          active={edge === "end"}
          onSelect={() => onEdgeChange("end")}
          onDayChange={(day) => type("end", day)}
          onEnter={onDone}
        />
      </div>
      <Calendar
        mode="range"
        selected={{
          from: startsOn ? promotionDayToDate(startsOn) : undefined,
          to: endsOn ? promotionDayToDate(endsOn) : undefined,
        }}
        onSelect={(_, day) => pick(format(day, "yyyy-MM-dd"))}
        month={month}
        onMonthChange={setMonth}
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

interface MarkerInputProps {
  ref?: React.Ref<HTMLInputElement>;
  id: string;
  label: string;
  /** The day (`yyyy-MM-dd`), or null for the default. */
  day: string | null;
  /** What an empty field means: « Immédiatement » or « Sans date de fin ». */
  placeholder: string;
  /** The first day it may take. */
  minDay: string;
  active: boolean;
  /** Clicked or typed in: the calendar sets this date next (not on focus, which the popup moves on its own). */
  onSelect: () => void;
  onDayChange: (day: string | null) => void;
  onEnter: () => void;
}

/** One date of the period, typed in the locale's short format (« 26/11/2026 »). */
const MarkerInput = ({
  ref,
  id,
  label,
  day,
  placeholder,
  minDay,
  active,
  onSelect,
  onDayChange,
  onEnter,
}: MarkerInputProps) => {
  const { dateFns: locale } = useFormatLocale();
  const shown = day ? format(promotionDayToDate(day), "P", { locale }) : "";
  // What is being typed; out of the field it shows the day as stored, so a
  // calendar click reads back at once.
  const [text, setText] = useState(shown);
  const [focused, setFocused] = useState(false);

  /** The typed day, when readable and not before `minDay`. */
  const readDay = (value: string) => {
    const parsed = parse(value.trim(), "P", promotionDayToDate(minDay), { locale });
    const next = isValid(parsed) ? format(parsed, "yyyy-MM-dd") : null;
    return next && next >= minDay ? next : null;
  };

  /** Empty goes back to the default; unreadable or too early is dropped (the stored day stays). */
  const commit = () => {
    if (!text.trim()) {
      onDayChange(null);
      return true;
    }
    const next = readDay(text);
    if (next) onDayChange(next);
    return next !== null;
  };

  return (
    <label
      htmlFor={id}
      onPointerDown={onSelect}
      className={cn(
        "flex min-w-0 cursor-text flex-col gap-0.5 rounded-lg border px-2.5 py-1.5 transition-colors has-focus-visible:ring-[3px] has-focus-visible:ring-ring/24 max-sm:min-h-11",
        active ? "border-primary bg-primary/5" : "border-input hover:bg-accent/50",
      )}
    >
      <span className="text-muted-foreground text-xs">{label}</span>
      <input
        ref={ref}
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        value={focused ? text : shown}
        placeholder={placeholder}
        onFocus={() => {
          setText(shown);
          setFocused(true);
        }}
        onChange={(event) => {
          setText(event.target.value);
          onSelect();
          // A whole day typed shows at once in the calendar (a partial year
          // reads as long gone, so it waits).
          const next = readDay(event.target.value);
          if (next) onDayChange(next);
        }}
        onBlur={() => {
          setFocused(false);
          commit();
        }}
        onKeyDown={(event) => {
          if (event.key !== "Enter") return;
          event.preventDefault();
          if (commit()) onEnter();
        }}
        className="w-full min-w-0 bg-transparent text-sm font-medium tabular-nums outline-none placeholder:text-foreground"
      />
    </label>
  );
};

interface ProductPromotionPeriodProps {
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
 * The offer's period as one field: « Dès le 27 nov. », « 27 nov. → 30 nov. »
 * or « Jusqu'au 30 nov. » (the end is optional, the start defaults to now).
 * It opens the period calendar under it; on a phone, a bottom sheet, as the
 * reservation date picker.
 */
export const ProductPromotionPeriod = ({
  promotion,
  timezone,
  disabled,
  invalid,
  onChange,
  calendarEdge,
  onCalendarEdgeChange,
}: ProductPromotionPeriodProps) => {
  const t = useTranslations("dashboard.products.form.promotion");
  const tPicker = useTranslations("common.dateTimePicker");
  const isMobile = useIsMobile();
  const fieldRef = useRef<HTMLButtonElement>(null);
  const today = useToday(timezone);
  const formatDay = useFormatDay(today);
  const open = calendarEdge !== null;
  const close = () => onCalendarEdgeChange(null);
  const { startsOn, endsOn } = promotion;

  const summary =
    startsOn && endsOn
      ? `${formatDay(startsOn)} → ${formatDay(endsOn)}`
      : startsOn
        ? t("from", { date: formatDay(startsOn) })
        : endsOn
          ? t("until", { date: formatDay(endsOn) })
          : null;

  // Low in the page the calendar would flip above the field and cover the
  // price: bring the field up first so it opens under it.
  useEffect(() => {
    if (open && !isMobile) fieldRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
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
    <div className="flex flex-col gap-2 sm:max-w-sm">
      <Label htmlFor="promotion-period">{t("period")}</Label>
      {/* Looks like the card's other pickers (« jour ▾ »): a field, not an
          action, with the chevron at its end. */}
      <button
        ref={fieldRef}
        id="promotion-period"
        type="button"
        disabled={disabled}
        aria-invalid={invalid || undefined}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => onCalendarEdgeChange(open ? null : startsOn && !endsOn ? "end" : "start")}
        className={cn(
          "border-input bg-background text-foreground ring-ring/24 focus-visible:border-ring aria-invalid:border-destructive/36 dark:bg-input/32 relative inline-flex min-h-9 w-full scroll-mt-24 items-center gap-2 rounded-lg border px-[calc(var(--spacing)*3_-_1px)] text-left text-base tabular-nums shadow-[0_1px_--theme(--color-black/4%)] outline-none transition-shadow focus-visible:ring-[3px] disabled:pointer-events-none disabled:opacity-64 max-sm:min-h-11 sm:text-sm [&_svg]:size-4 [&_svg]:shrink-0",
          open && "border-ring ring-[3px]",
        )}
      >
        <CalendarClock className="text-muted-foreground" />
        <span className={cn("min-w-0 flex-1 truncate", !summary && "text-muted-foreground")}>
          {summary ?? `${t("immediately")} → ${t("noEnd")}`}
        </span>
        <ChevronDown className="text-muted-foreground" />
      </button>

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
          <PopoverPopup anchor={fieldRef} side="bottom" align="start" className="w-auto">
            {calendar(false)}
          </PopoverPopup>
        </Popover>
      )}
    </div>
  );
};

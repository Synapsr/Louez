"use client";

import { useEffect, useRef } from "react";

import { format } from "date-fns";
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
  const formatDay = useFormatDay(today);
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

  const markers = [
    {
      edge: "start" as const,
      label: t("seasonStartDate"),
      value: startsOn ? formatDay(startsOn) : t("promotion.immediately"),
    },
    {
      edge: "end" as const,
      label: t("seasonEndDate"),
      value: endsOn ? formatDay(endsOn) : t("promotion.noEnd"),
    },
  ];

  return (
    // `w-min` pins the width to the calendar, so the texts wrap instead of resizing it.
    <div className={cn("flex flex-col gap-2", inSheet ? "w-full" : "w-min")}>
      <div className="grid grid-cols-2 gap-1.5">
        {markers.map((marker) => (
          <button
            key={marker.edge}
            type="button"
            aria-pressed={edge === marker.edge}
            onClick={() => onEdgeChange(marker.edge)}
            className={cn(
              "flex min-w-0 flex-col items-start gap-0.5 rounded-lg border px-2.5 py-1.5 text-left transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/24 max-sm:min-h-11",
              edge === marker.edge ? "border-primary bg-primary/5" : "border-input hover:bg-accent/50",
            )}
          >
            <span className="text-muted-foreground text-xs">{marker.label}</span>
            <span className="w-full truncate text-sm font-medium tabular-nums">{marker.value}</span>
          </button>
        ))}
      </div>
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

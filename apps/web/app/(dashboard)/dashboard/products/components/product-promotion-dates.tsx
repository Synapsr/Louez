"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";

import { addDays, addMonths, format, isValid, parse } from "date-fns";
import { formatInTimeZone } from "date-fns-tz";
import { CalendarClock, Check, ChevronDown, ChevronLeft } from "lucide-react";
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
  DrawerTrigger,
  Popover,
  PopoverPopup,
  PopoverTrigger,
} from "@louez/ui";
import { useIsMobile } from "@louez/ui/hooks/use-mobile";
import { cn } from "@louez/utils";

import { useFormatLocale } from "@/hooks/use-format-locale";
import { usePricingNow } from "@/hooks/use-pricing-now";
import { promotionDayToDate } from "@/lib/utils/util.promotion-dates";

type Edge = "start" | "end";

const toDay = (date: Date) => format(date, "yyyy-MM-dd");

/** The reservation date picker's phone calendar: full width, comfortable cells. */
const SHEET_CALENDAR_PROPS = {
  fill: true,
  className: "p-zero [--cell-size:2.25rem]",
};

interface ProductPromotionDateChipsProps {
  promotion: ProductPromotion;
  timezone: string;
  disabled: boolean;
  invalid: boolean;
  onChange: (promotion: ProductPromotion) => void;
}

/**
 * When the offer runs, read as a sentence: « Début · Immédiatement » and
 * « Fin · Sans date de fin » until changed. Each chip opens the shortcuts a
 * merchant reaches for (tomorrow, one week, one month), and a calendar —
 * with the day typed by hand — for anything else.
 */
export const ProductPromotionDateChips = ({
  promotion,
  timezone,
  disabled,
  invalid,
  onChange,
}: ProductPromotionDateChipsProps) => {
  const now = usePricingNow();
  const today = formatInTimeZone(now, timezone, "yyyy-MM-dd");
  const { startsOn, endsOn } = promotion;
  const base = startsOn ?? today;

  const setStart = (day: string | null) =>
    // A start after the current end drops that end.
    onChange({
      ...promotion,
      startsOn: day,
      endsOn: day && endsOn && endsOn < day ? null : endsOn,
    });
  const setEnd = (day: string | null) => onChange({ ...promotion, endsOn: day });

  return (
    // Two columns, as « Réduction | Prix pendant l'offre » above; stacked on a phone.
    <div className="grid gap-xl sm:grid-cols-2">
      <DateChip
        edge="start"
        day={startsOn}
        today={today}
        // No lower limit on the start, as before: an offer that already
        // began keeps its day, and one may be dated back.
        minDay={null}
        disabled={disabled}
        invalid={invalid}
        presets={[
          { key: "now", day: null },
          { key: "tomorrow", day: toDay(addDays(promotionDayToDate(today), 1)) },
        ]}
        onPick={setStart}
      />
      <DateChip
        edge="end"
        day={endsOn}
        today={today}
        minDay={base}
        disabled={disabled}
        invalid={invalid}
        presets={[
          { key: "noEnd", day: null },
          // The offer's last day, counted from its first: 7 days, one month.
          { key: "week", day: toDay(addDays(promotionDayToDate(base), 6)) },
          { key: "month", day: toDay(addDays(addMonths(promotionDayToDate(base), 1), -1)) },
        ]}
        onPick={setEnd}
      />
    </div>
  );
};

type PresetKey = "now" | "tomorrow" | "noEnd" | "week" | "month";

interface DateChipProps {
  edge: Edge;
  /** The day (`yyyy-MM-dd`), or null for the default (« Immédiatement », « Sans date de fin »). */
  day: string | null;
  today: string;
  /** The first day it may take; null: any day. */
  minDay: string | null;
  disabled: boolean;
  invalid: boolean;
  presets: Array<{ key: PresetKey; day: string | null }>;
  onPick: (day: string | null) => void;
}

const DateChip = ({
  edge,
  day,
  today,
  minDay,
  disabled,
  invalid,
  presets,
  onPick,
}: DateChipProps) => {
  const t = useTranslations("dashboard.products.form.promotion");
  const tCommon = useTranslations("common");
  const { dateFns: locale } = useFormatLocale();
  const isMobile = useIsMobile();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<"menu" | "calendar">("menu");
  const triggerRef = useRef<HTMLButtonElement>(null);

  // The calendar is much taller than the shortcuts: low in the page it would
  // run off the screen, so bring the chip up first and let it open below.
  useEffect(() => {
    if (open && view === "calendar" && !isMobile) {
      triggerRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
    }
  }, [open, view, isMobile]);

  const formatDay = (value: string) =>
    format(
      promotionDayToDate(value),
      value.slice(0, 4) === today.slice(0, 4) ? "d MMM" : "d MMM yyyy",
      {
        locale,
      },
    );
  const presetLabel: Record<PresetKey, string> = {
    now: t("immediately"),
    tomorrow: tCommon("tomorrow"),
    noEnd: t("noEnd"),
    week: t("forOneWeek"),
    month: t("forOneMonth"),
  };
  const edgeLabel = tCommon(
    edge === "start" ? "dateTimePicker.startTime" : "dateTimePicker.endTime",
  );
  const current = presets.find((preset) => preset.day === day);
  const value = day ? formatDay(day) : presetLabel[presets[0].key];

  const openChange = (next: boolean) => {
    setOpen(next);
    if (next) setView("menu");
  };
  const pick = (next: string | null) => {
    onPick(next);
    setOpen(false);
  };

  const content = (inSheet: boolean): ReactNode =>
    view === "menu" ? (
      // The shortcuts, the current one checked, then the calendar for any other day.
      <div className={cn("flex flex-col gap-xxs", inSheet ? "w-full" : "w-60")} role="menu">
        {presets.map((preset) => (
          <ChipOption
            key={preset.key}
            selected={current?.key === preset.key}
            label={presetLabel[preset.key]}
            hint={preset.day ? formatDay(preset.day) : undefined}
            onClick={() => pick(preset.day)}
          />
        ))}
        <div className="my-xs h-px bg-border" />
        <ChipOption
          selected={Boolean(day) && !current}
          label={tCommon("dateTimePicker.chooseDate")}
          hint={day && !current ? formatDay(day) : undefined}
          icon={<CalendarClock className="size-4" />}
          onClick={() => setView("calendar")}
        />
      </div>
    ) : (
      <DayPicker
        label={edgeLabel}
        day={day}
        today={today}
        minDay={minDay}
        inSheet={inSheet}
        backLabel={tCommon("back")}
        onBack={() => setView("menu")}
        onPick={pick}
      />
    );

  // A chip that reads « Début · Immédiatement »: what it sets, then its value.
  const trigger = (
    <button
      ref={triggerRef}
      type="button"
      disabled={disabled}
      aria-invalid={invalid || undefined}
      className={cn(
        "inline-flex h-9 w-full min-w-0 items-center gap-s",
        "scroll-mt-24 corner-full edge-s px-l",
        "text-body-m tabular-nums",
        "border-input bg-background ring-ring/24 outline-none transition-colors",
        "hover:bg-accent/50",
        "focus-visible:border-ring",
        "aria-invalid:border-destructive/36",
        "focus-visible:ring-[3px]",
        "disabled:pointer-events-none disabled:opacity-64",
        "pointer-coarse:h-11",
        "[&_svg]:size-4 [&_svg]:shrink-0",
        open && "border-ring ring-[3px]",
      )}
    />
  );
  const triggerContent = (
    <>
      <CalendarClock className="text-muted-foreground" />
      <span className="text-muted-foreground">{edgeLabel}</span>
      <span aria-hidden className="text-muted-foreground">
        ·
      </span>
      <span className="min-w-0 flex-1 truncate text-start font-medium">{value}</span>
      <ChevronDown className="text-muted-foreground" />
    </>
  );

  if (isMobile) {
    return (
      <Drawer open={open} onOpenChange={openChange} position="bottom">
        <DrawerTrigger render={trigger}>{triggerContent}</DrawerTrigger>
        <DrawerPopup showCloseButton>
          <DrawerHeader>
            <DrawerTitle>{edgeLabel}</DrawerTitle>
          </DrawerHeader>
          <DrawerPanel>{content(true)}</DrawerPanel>
        </DrawerPopup>
      </Drawer>
    );
  }

  return (
    <Popover open={open} onOpenChange={openChange}>
      <PopoverTrigger render={trigger}>{triggerContent}</PopoverTrigger>
      {/* No size animation: switching from the shortcuts to the calendar
          must take the calendar's width at once, or it is cut. */}
      <PopoverPopup side="bottom" align="start" animateContent={false} className="w-auto p-xs">
        {content(false)}
      </PopoverPopup>
    </Popover>
  );
};

interface ChipOptionProps {
  selected: boolean;
  label: string;
  /** The day the shortcut lands on, said on the right (« 2 déc. »). */
  hint?: string;
  icon?: ReactNode;
  onClick: () => void;
}

const ChipOption = ({ selected, label, hint, icon, onClick }: ChipOptionProps) => (
  <button
    type="button"
    role="menuitemradio"
    aria-checked={selected}
    onClick={onClick}
    className={cn(
      "flex min-h-9 w-full items-center gap-m",
      "corner-s px-m",
      "text-left text-body-m",
      "outline-none",
      "hover:bg-accent focus-visible:bg-accent max-sm:min-h-12",
    )}
  >
    <span className="flex size-4 shrink-0 items-center justify-center text-primary">
      {selected ? <Check className="size-4" /> : icon}
    </span>
    <span className={cn("flex-1", selected && "font-medium")}>{label}</span>
    {hint && <span className="text-muted-foreground text-body-s tabular-nums">{hint}</span>}
  </button>
);

interface DayPickerProps {
  label: string;
  day: string | null;
  today: string;
  /** The first day it may take; null: any day. */
  minDay: string | null;
  inSheet: boolean;
  backLabel: string;
  onBack: () => void;
  onPick: (day: string) => void;
}

/** One day: typed in the locale's short format (« 26/11/2026 ») or clicked. */
const DayPicker = ({
  label,
  day,
  today,
  minDay,
  inSheet,
  backLabel,
  onBack,
  onPick,
}: DayPickerProps) => {
  const { dateFns: locale } = useFormatLocale();
  const [text, setText] = useState(day ? format(promotionDayToDate(day), "P", { locale }) : "");
  const [month, setMonth] = useState(() => promotionDayToDate(day ?? minDay ?? today));

  /** The typed day, when readable and not before `minDay`. */
  const readDay = (value: string) => {
    const parsed = parse(value.trim(), "P", promotionDayToDate(minDay ?? today), { locale });
    const next = isValid(parsed) ? toDay(parsed) : null;
    return next && (minDay === null || next >= minDay) ? next : null;
  };

  // The day being typed shows as selected as soon as it reads, else the stored one.
  const selected = readDay(text) ?? day;

  return (
    <div className={cn("flex flex-col gap-m", inSheet ? "w-full" : "w-min p-xs")}>
      <div className="flex items-center gap-xs">
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          touch
          aria-label={backLabel}
          onClick={onBack}
          className="text-muted-foreground shrink-0"
        >
          <ChevronLeft />
        </Button>
        <input
          type="text"
          inputMode="numeric"
          autoComplete="off"
          autoFocus
          aria-label={label}
          value={text}
          placeholder={format(promotionDayToDate(minDay ?? today), "P", { locale })}
          onChange={(event) => {
            setText(event.target.value);
            // A whole day typed shows at once in the calendar.
            const next = readDay(event.target.value);
            if (next) setMonth(promotionDayToDate(next));
          }}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            const next = readDay(text);
            if (next) onPick(next);
          }}
          className={cn(
            "h-8 w-full min-w-0",
            "corner-m edge-s px-l",
            "text-body-m tabular-nums",
            "border-input bg-background ring-ring/24 outline-none",
            "focus-visible:border-ring focus-visible:ring-[3px] pointer-coarse:h-11",
          )}
        />
      </div>
      <Calendar
        mode="single"
        selected={selected ? promotionDayToDate(selected) : undefined}
        onSelect={(date) => date && onPick(toDay(date))}
        month={month}
        onMonthChange={setMonth}
        disabled={minDay ? { before: promotionDayToDate(minDay) } : undefined}
        today={promotionDayToDate(today)}
        locale={locale}
        {...(inSheet ? SHEET_CALENDAR_PROPS : {})}
      />
    </div>
  );
};

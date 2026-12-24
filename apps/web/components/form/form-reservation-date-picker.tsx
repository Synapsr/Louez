"use client";

import * as React from "react";
import { addMilliseconds, format, isValid, parse } from "date-fns";
import { CalendarIcon, Clock } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useFittingVariant } from "@/hooks/use-fitting-variant";
import { useFormatLocale } from "@/hooks/use-format-locale";
import {
  de,
  en,
  es,
  fr as chronoFr,
  it,
  ja,
  nl,
  pt,
  ru,
  sv,
  uk,
  zh,
  type ParsedResult,
  type ParsingOption,
} from "chrono-node";

import {
  Button,
  Calendar,
  Drawer,
  DrawerFooter,
  DrawerHeader,
  DrawerPanel,
  DrawerPopup,
  DrawerTitle,
  DrawerTrigger,
  Input,
  Label,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@louez/ui";
import {
  Field,
  FieldControl,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@louez/ui/components/field";
import { useIsMobile } from "@louez/ui/hooks/use-mobile";
import { buildStoreDate, cn, toCalendarDay, toStoreDate, toStoreTime } from "@louez/utils";

import { formatStoreDate } from "@/lib/utils/store-date";
import { getFieldError, useFieldContext } from "@/hooks/form/form-context";

/**
 * The time of a date as the time slots and `buildStoreDate` read it: 24-hour
 * "HH:mm" whatever the language. The `TIME_ONLY` preset is for reading; in
 * English it says "9:00 AM", which `buildStoreDate` turns into an Invalid Date.
 */
const STORE_TIME_PATTERN = "HH:mm";

type DateSuggestion = {
  label: string;
  date: Date;
};

type ChronoLocale = {
  parse: (text: string, ref?: Date, option?: ParsingOption) => ParsedResult[];
};

const CHRONO_LOCALES: Record<string, ChronoLocale> = {
  de,
  en,
  es,
  fr: chronoFr,
  it,
  ja,
  nl,
  pt,
  ru,
  sv,
  uk,
  zh,
};

export type ReservationDateRangeLink = {
  /** Which endpoint of the shared range this field edits. */
  role: "start" | "end";
  /** Current value of the opposite endpoint. */
  otherValue: Date | undefined;
  /** Called when a range selection updates the opposite endpoint. */
  onOtherChange: (date: Date | undefined) => void;
};

export type ReservationDatePickerControlProps = {
  value: Date | undefined;
  onChange: (date: Date | undefined) => void;
  /** When provided, the calendar becomes a two-month range picker shared between both endpoints. */
  range?: ReservationDateRangeLink;
  fixedRangeStart?: Date;
  label?: string;
  description?: string;
  placeholder?: string;
  disabled?: boolean;
  disabledDates?: (date: Date) => boolean;
  minTime?: string;
  maxTime?: string;
  timeStep?: number;
  timezone?: string;
  className?: string;
  defaultTime?: string;
  autoCloseOnTimeSelect?: boolean;
  onAutoClose?: () => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  error?: string;
  inputClassName?: string;
  id?: string;
  referenceDate?: Date;
  /** When false, the control is date-only: no time UI, date-only formatting. */
  showTime?: boolean;
  /**
   * The months the calendar's menus reach, when the default (5 years back,
   * 10 ahead) does not fit: a birth date goes back decades.
   */
  calendarBounds?: { startMonth: Date; endMonth: Date };
  /**
   * While the field is not being edited, read the date with its day of the
   * week, in full when the field is wide enough and abbreviated when not. The
   * text typed and parsed on focus stays the same. For a reservation's period,
   * where the day says when the shop is open.
   */
  showWeekday?: boolean;
};

function generateTimeOptions(step = 30, minTime = "00:00", maxTime = "23:59") {
  const options: { value: string; label: string }[] = [];
  const [minHour, minMinute] = minTime.split(":").map(Number);
  const [maxHour, maxMinute] = maxTime.split(":").map(Number);
  const minTotal = minHour * 60 + minMinute;
  const maxTotal = maxHour * 60 + maxMinute;

  for (let hour = 0; hour < 24; hour += 1) {
    for (let minute = 0; minute < 60; minute += step) {
      const total = hour * 60 + minute;
      if (total < minTotal || total > maxTotal) continue;

      const value = `${hour.toString().padStart(2, "0")}:${minute.toString().padStart(2, "0")}`;
      options.push({ value, label: value });
    }
  }

  return options;
}

function parseExplicitDate(value: string, referenceDate: Date) {
  const formats = [
    "dd/MM/yyyy HH:mm",
    "dd/MM/yyyy H:mm",
    "dd/MM/yyyy",
    "dd-MM-yyyy HH:mm",
    "dd-MM-yyyy H:mm",
    "dd-MM-yyyy",
    "yyyy-MM-dd HH:mm",
    "yyyy-MM-dd H:mm",
    "yyyy-MM-dd",
  ];

  for (const pattern of formats) {
    const parsed = parse(value, pattern, referenceDate);
    if (isValid(parsed)) return parsed;
  }

  return undefined;
}

function getChronoLocale(locale: string) {
  const language = locale.toLowerCase().split("-")[0];
  return CHRONO_LOCALES[language] ?? en;
}

function normalizeNaturalDateInput(value: string, locale: string) {
  const language = locale.toLowerCase().split("-")[0];
  if (language !== "fr") return value;

  return value.replace(/\b(ajrd|auj|ajd|aujd)\b/gi, "aujourd'hui");
}

function hasTimeIntent(value: string) {
  return (
    /\b(midi|noon|minuit|midnight)\b/i.test(value) ||
    /\b\d{1,2}([:.]\d{2})?\s?(am|pm)\b/i.test(value) ||
    /\b\d{1,2}\s?(h|heure|heures)\b/i.test(value) ||
    /\b(à|a|at|um|às|alle|om|kl)\s*\d{1,2}([:.h]\d{2})?\b/i.test(value)
  );
}

/** A date parsed from the text: what it reads is the store's clock, not the browser's. */
function readOnStoreClock(date: Date, timezone?: string) {
  return buildStoreDate(date, format(date, STORE_TIME_PATTERN), timezone);
}

function applyFallbackTime(date: Date, input: string, fallbackTime: string, timezone?: string) {
  if (hasTimeIntent(input)) return readOnStoreClock(date, timezone);

  return buildStoreDate(date, fallbackTime, timezone);
}

function applyParsedFallbackTime(
  result: ParsedResult,
  input: string,
  fallbackTime: string,
  timezone?: string,
) {
  if (result.start.isCertain("hour")) return readOnStoreClock(result.date(), timezone);

  return applyFallbackTime(result.date(), input, fallbackTime, timezone);
}

function formatSuggestionLabel(result: ParsedResult, locale: string) {
  const label = result.text.trim();
  const language = locale.toLowerCase().split("-")[0];

  if (
    language === "fr" &&
    result.start.isCertain("hour") &&
    /\b(à|a)\s*\d{1,2}$/.test(label) &&
    !/\b\d{1,2}\s?(h|heure|heures)$/.test(label)
  ) {
    return `${label}h`;
  }

  return label;
}

function formatReferenceDaySuggestionLabel(value: string, locale: string) {
  const label = value.trim();
  const language = locale.toLowerCase().split("-")[0];

  if (
    language === "fr" &&
    /\b(à|a)\s*\d{1,2}$/.test(label) &&
    !/\b\d{1,2}\s?(h|heure|heures)$/.test(label)
  ) {
    return `${label}h`;
  }

  return label;
}

/**
 * A date rebuilt from its day and time, with its own seconds: the picker does
 * not show them, and the endpoint of a range left as it was must not change.
 */
function rebuildDate(
  day: Date,
  time: string,
  current: Date | undefined,
  timezone: string | undefined,
) {
  const date = buildStoreDate(day, time, timezone);
  if (!current) return date;
  return addMilliseconds(date, current.getSeconds() * 1000 + current.getMilliseconds());
}

function parseReferenceDayDate(
  value: string,
  referenceDate: Date | undefined,
  fallbackTime: string,
  timezone?: string,
) {
  if (!referenceDate) return undefined;

  const match = value
    .trim()
    .match(
      /^(?:le\s+)?(\d{1,2})(?:\s*(?:à|a|at)\s*(\d{1,2})(?:(?:[:h])(\d{2}))?\s*(?:h|heure|heures)?)?$/i,
    );
  if (!match) return undefined;

  const day = Number(match[1]);
  const hour = match[2] ? Number(match[2]) : undefined;
  const minute = match[3] ? Number(match[3]) : 0;
  if (day < 1 || day > 31) return undefined;
  if (hour !== undefined && (hour < 0 || hour > 23)) return undefined;
  if (minute < 0 || minute > 59) return undefined;

  const referenceDay = toCalendarDay(referenceDate, timezone);
  const dateInReferenceMonth = new Date(referenceDay.getFullYear(), referenceDay.getMonth(), day);
  if (dateInReferenceMonth.getMonth() !== referenceDay.getMonth()) {
    return undefined;
  }

  const time =
    hour === undefined
      ? fallbackTime
      : `${hour.toString().padStart(2, "0")}:${minute.toString().padStart(2, "0")}`;

  return buildStoreDate(dateInReferenceMonth, time, timezone);
}

function parseNaturalDates(
  value: string,
  locale: string,
  referenceDate: Date = new Date(),
  timezone?: string,
) {
  return getChronoLocale(locale).parse(
    normalizeNaturalDateInput(value, locale),
    // "Tomorrow" or "in two hours" count from what the store's clock reads.
    timezone
      ? new Date(`${toStoreDate(referenceDate, timezone)}T${toStoreTime(referenceDate, timezone)}`)
      : referenceDate,
    {
      forwardDate: true,
    },
  );
}

function getCalendarNavigationBounds(selectedDate: Date | undefined) {
  const currentYear = new Date().getFullYear();
  const selectedYear = selectedDate?.getFullYear() ?? currentYear;
  const startYear = Math.min(currentYear - 5, selectedYear - 5);
  const endYear = Math.max(currentYear + 10, selectedYear + 10);

  return {
    startMonth: new Date(startYear, 0),
    endMonth: new Date(endYear, 11),
  };
}

function parseManualDate(
  value: string,
  fallbackTime: string,
  locale: string,
  referenceDate?: Date,
  timezone?: string,
) {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  const normalized = normalizeNaturalDateInput(trimmed, locale);

  const referenceDayDate = parseReferenceDayDate(normalized, referenceDate, fallbackTime, timezone);
  if (referenceDayDate) return referenceDayDate;

  const explicitDate = parseExplicitDate(normalized, referenceDate ?? new Date());
  if (explicitDate) return applyFallbackTime(explicitDate, normalized, fallbackTime, timezone);

  const suggestion = parseNaturalDates(normalized, locale, referenceDate, timezone)[0];
  if (!suggestion) return undefined;

  return applyParsedFallbackTime(suggestion, normalized, fallbackTime, timezone);
}

export function ReservationDatePickerControl({
  value,
  onChange,
  range,
  fixedRangeStart,
  label,
  description,
  placeholder,
  disabled = false,
  disabledDates,
  minTime = "00:00",
  maxTime = "23:59",
  timeStep = 30,
  timezone,
  className,
  defaultTime,
  autoCloseOnTimeSelect = false,
  onAutoClose,
  open: controlledOpen,
  onOpenChange,
  error,
  inputClassName,
  id,
  referenceDate,
  showTime = true,
  calendarBounds,
  showWeekday = false,
}: ReservationDatePickerControlProps) {
  const t = useTranslations("common.dateTimePicker");
  // The language parses what is typed; the regional locale formats what is read.
  const locale = useLocale();
  const { dateFns: dateLocale, intl: formatLocale } = useFormatLocale();
  const isMobile = useIsMobile();
  const resolvedTimezone = timezone?.trim() || undefined;
  const [inputValue, setInputValue] = React.useState("");
  const [isFocused, setIsFocused] = React.useState(false);
  // Typed into since focus or the last commit: only then is the text the
  // member's, to parse; otherwise it follows `value`, even while focused.
  const [isEditing, setIsEditing] = React.useState(false);
  const [internalOpen, setInternalOpen] = React.useState(false);
  const isControlled = controlledOpen !== undefined;
  const isOpen = isControlled ? controlledOpen : internalOpen;
  const setIsOpen = React.useCallback(
    (nextOpen: boolean) => {
      if (isControlled) {
        onOpenChange?.(nextOpen);
        return;
      }
      setInternalOpen(nextOpen);
    },
    [isControlled, onOpenChange],
  );

  const timeOptions = React.useMemo(
    () => generateTimeOptions(timeStep, minTime, maxTime),
    [maxTime, minTime, timeStep],
  );

  const currentTime = value
    ? formatStoreDate(value, resolvedTimezone, STORE_TIME_PATTERN, locale)
    : timeOptions[0]?.value || "00:00";

  const findClosestTimeSlot = React.useCallback(
    (target: string) => {
      const [targetHour, targetMinute] = target.split(":").map(Number);
      const targetTotal = targetHour * 60 + targetMinute;
      let closest = timeOptions[0]?.value || "00:00";
      let closestDiff = Infinity;

      for (const option of timeOptions) {
        const [hour, minute] = option.value.split(":").map(Number);
        const diff = Math.abs(hour * 60 + minute - targetTotal);
        if (diff < closestDiff) {
          closest = option.value;
          closestDiff = diff;
        }
      }

      return closest;
    },
    [timeOptions],
  );

  const baseFallbackTime = defaultTime
    ? findClosestTimeSlot(defaultTime)
    : timeOptions[0]?.value || "00:00";
  const fallbackTime = value ? currentTime : baseFallbackTime;
  const otherFallbackTime = range?.otherValue
    ? formatStoreDate(range.otherValue, resolvedTimezone, STORE_TIME_PATTERN, locale)
    : baseFallbackTime;

  const suggestions = React.useMemo<DateSuggestion[]>(() => {
    const query = inputValue.trim();
    if (!query) return [];

    const referenceDayDate = parseReferenceDayDate(
      normalizeNaturalDateInput(query, locale),
      referenceDate,
      fallbackTime,
      resolvedTimezone,
    );
    if (referenceDayDate) {
      return [
        {
          label: formatReferenceDaySuggestionLabel(query, locale),
          date: referenceDayDate,
        },
      ];
    }

    return parseNaturalDates(query, locale, referenceDate, resolvedTimezone)
      .map((result) => ({
        label: formatSuggestionLabel(result, locale),
        date: applyParsedFallbackTime(result, query, fallbackTime, resolvedTimezone),
      }))
      .filter((suggestion) => !Number.isNaN(suggestion.date.getTime()))
      .slice(0, 4);
  }, [fallbackTime, inputValue, locale, referenceDate, resolvedTimezone]);

  const pickerDate = value ? toCalendarDay(value, resolvedTimezone) : undefined;
  const pickerOtherDate = range?.otherValue
    ? toCalendarDay(range.otherValue, resolvedTimezone)
    : undefined;
  const pickerFixedStart = fixedRangeStart
    ? toCalendarDay(fixedRangeStart, resolvedTimezone)
    : undefined;
  const rangeSelected = range
    ? range.role === "start"
      ? { from: pickerDate, to: pickerOtherDate }
      : { from: pickerOtherDate, to: pickerDate }
    : pickerFixedStart
      ? { from: pickerFixedStart, to: pickerDate }
      : undefined;
  const calendarNavigationBounds = React.useMemo(
    () => calendarBounds ?? getCalendarNavigationBounds(pickerDate ?? pickerOtherDate),
    [calendarBounds, pickerDate, pickerOtherDate],
  );
  // Dimmed: the days before the store's today.
  const pastDays = { past: { before: toCalendarDay(new Date(), resolvedTimezone) } };
  const inputId = id ?? label;
  // The hint and the error get ids of their own: `inputId` may be the label,
  // spaces and all, which would split in `aria-describedby`.
  const hintId = React.useId();
  const formattedValue = React.useCallback(
    (date: Date) => {
      const format = showTime ? "PPPp" : "PPP";
      return formatStoreDate(date, resolvedTimezone, format, formatLocale);
    },
    [formatLocale, resolvedTimezone, showTime],
  );

  // The date with its day, the full reading first: what the field reads when not edited.
  const inputRef = React.useRef<HTMLInputElement>(null);
  const weekdayVariants = React.useMemo(
    () =>
      showWeekday && value
        ? (showTime
            ? (["FULL_DATETIME", "SHORT_DATETIME_WITH_YEAR"] as const)
            : (["FULL_DATE", "WEEKDAY_DATE_WITH_YEAR"] as const)
          ).map((preset) => formatStoreDate(value, resolvedTimezone, preset, formatLocale))
        : [],
    [formatLocale, resolvedTimezone, showTime, showWeekday, value],
  );
  const weekdayVariant = useFittingVariant(inputRef, weekdayVariants);
  const fullWeekdayValue = weekdayVariants[0];
  // Only a display: `inputValue` keeps the editable text, which focus brings back.
  const displayedValue =
    !isFocused && weekdayVariants.length > 0 ? weekdayVariants[weekdayVariant] : inputValue;

  React.useEffect(() => {
    if (isFocused && isEditing) return;

    setInputValue(value ? formattedValue(value) : "");
  }, [formattedValue, isEditing, isFocused, value]);

  const handleDateSelect = (selectedDate: Date | undefined) => {
    if (!selectedDate) {
      onChange(undefined);
      return;
    }

    onChange(buildStoreDate(selectedDate, fallbackTime, resolvedTimezone));

    if (!showTime) {
      setIsOpen(false);
      onAutoClose?.();
    }
  };

  const rangeStartDate = range ? (range.role === "start" ? value : range.otherValue) : undefined;
  const rangeEndDate = range ? (range.role === "end" ? value : range.otherValue) : undefined;

  const handleRangeSelect = (selectedRange: { from?: Date; to?: Date } | undefined) => {
    if (!range) return;

    const startTime = range.role === "start" ? fallbackTime : otherFallbackTime;
    const endTime = range.role === "end" ? fallbackTime : otherFallbackTime;
    const nextStart = selectedRange?.from
      ? rebuildDate(selectedRange.from, startTime, rangeStartDate, resolvedTimezone)
      : undefined;
    const nextEnd = selectedRange?.to
      ? rebuildDate(selectedRange.to, endTime, rangeEndDate, resolvedTimezone)
      : undefined;

    if (range.role === "start") {
      onChange(nextStart);
      range.onOtherChange(nextEnd);
    } else {
      range.onOtherChange(nextStart);
      onChange(nextEnd);
    }

    if (!showTime && nextStart && nextEnd) {
      setIsOpen(false);
      onAutoClose?.();
    }
  };

  const rangeStartTime = rangeStartDate
    ? formatStoreDate(rangeStartDate, resolvedTimezone, STORE_TIME_PATTERN, locale)
    : timeOptions[0]?.value || "00:00";
  const rangeEndTime = rangeEndDate
    ? formatStoreDate(rangeEndDate, resolvedTimezone, STORE_TIME_PATTERN, locale)
    : timeOptions[0]?.value || "00:00";

  const handleRangeTimeChange = (endpoint: "start" | "end", time: string | null) => {
    if (!range || time === null) return;

    const target = endpoint === "start" ? rangeStartDate : rangeEndDate;
    if (!target) return;

    const day = toCalendarDay(target, resolvedTimezone);
    const next = rebuildDate(day, time, target, resolvedTimezone);
    if (endpoint === range.role) {
      onChange(next);
    } else {
      range.onOtherChange(next);
    }
  };

  const handleTimeChange = (time: string | null) => {
    if (!value || time === null) return;

    const day = toCalendarDay(value, resolvedTimezone);
    onChange(rebuildDate(day, time, value, resolvedTimezone));

    if (autoCloseOnTimeSelect) {
      setIsOpen(false);
      onAutoClose?.();
    }
  };

  const commitInput = () => {
    // Nothing typed, or the text given back as it was: nothing to parse. A
    // round trip through the parser would drop the seconds, and the untouched
    // field would count as an edit; a text left from before `value` changed
    // would undo it.
    setIsEditing(false);
    const untouched = value ? inputValue === formattedValue(value) : !inputValue.trim();
    if (!isEditing || untouched) return;

    if (!inputValue.trim()) {
      onChange(undefined);
      return;
    }

    const parsed = parseManualDate(
      inputValue,
      fallbackTime,
      locale,
      referenceDate,
      resolvedTimezone,
    );
    if (!parsed) return;

    onChange(parsed);
    setInputValue(formattedValue(parsed));
  };

  const applySuggestion = (suggestion: DateSuggestion) => {
    const parsed = parseManualDate(
      suggestion.label,
      fallbackTime,
      locale,
      referenceDate,
      resolvedTimezone,
    );
    const nextDate = parsed ?? suggestion.date;
    onChange(nextDate);
    setInputValue(formattedValue(nextDate));
    // The input keeps the focus (the pick does not take it): it shows the new text.
    setIsEditing(false);
  };

  // Day cells are square by default, so a full-width grid grows as tall as it
  // is wide and pushes the time controls off the sheet. `fill` keeps the width
  // but caps the rows, so a six-week month fits with room to spare.
  const mobileCalendarProps = {
    fill: true,
    className: "p-zero [--cell-size:2.25rem]",
  };

  const calendarElement =
    range || pickerFixedStart ? (
      <Calendar
        mode="range"
        // Two months side by side never fit a phone, and stacked they turn the
        // sheet into a scroll marathon — one month at a time, navigable instead.
        numberOfMonths={isMobile || pickerFixedStart ? 1 : 2}
        selected={rangeSelected}
        defaultMonth={
          pickerFixedStart
            ? (pickerDate ?? pickerFixedStart)
            : (rangeSelected?.from ?? rangeSelected?.to)
        }
        captionLayout="dropdown"
        startMonth={calendarNavigationBounds.startMonth}
        endMonth={calendarNavigationBounds.endMonth}
        modifiers={pastDays}
        modifiersClassNames={{ past: "opacity-50" }}
        onSelect={(selectedRange, selectedDay) => {
          if (pickerFixedStart) {
            handleDateSelect(selectedDay);
          } else {
            handleRangeSelect(selectedRange);
          }
        }}
        disabled={disabledDates}
        initialFocus
        locale={dateLocale}
        {...(isMobile ? mobileCalendarProps : {})}
      />
    ) : (
      <Calendar
        mode="single"
        selected={pickerDate}
        defaultMonth={pickerDate}
        captionLayout="dropdown"
        startMonth={calendarNavigationBounds.startMonth}
        endMonth={calendarNavigationBounds.endMonth}
        modifiers={pastDays}
        modifiersClassNames={{ past: "opacity-50" }}
        onSelect={handleDateSelect}
        disabled={disabledDates}
        initialFocus
        locale={dateLocale}
        {...(isMobile ? mobileCalendarProps : {})}
      />
    );

  // Inline label beside its select on the desktop popover; stacked above a
  // full-width select on the phone, where "Start 21:30 End 21:30" on one line
  // wraps into a ragged column instead of reading as two fields.
  const renderTimeField = (fieldLabel: string, control: React.ReactNode) => (
    <div
      className={cn("flex items-center gap-m", isMobile && "min-w-0 flex-col items-stretch gap-s")}
    >
      <div className="flex items-center gap-m">
        <Clock className="text-muted-foreground h-4 w-4 shrink-0" />
        <Label className="text-body-m font-medium">{fieldLabel}</Label>
      </div>
      {control}
    </div>
  );

  const timeTriggerClassName = cn("w-24", isMobile && "w-full");

  const timeOptionItems = timeOptions.map((option) => (
    <SelectItem key={option.value} value={option.value} label={option.label}>
      {option.label}
    </SelectItem>
  ));

  const timeControls = !showTime ? null : range ? (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-x-xl gap-y-m",
        isMobile && "grid grid-cols-2 items-start gap-l",
      )}
    >
      {renderTimeField(
        t("startTime"),
        <Select
          value={rangeStartTime}
          onValueChange={(time) => handleRangeTimeChange("start", time)}
          disabled={!rangeStartDate}
        >
          <SelectTrigger className={timeTriggerClassName}>
            <SelectValue placeholder="--:--">
              {rangeStartDate ? rangeStartTime : "--:--"}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>{timeOptionItems}</SelectContent>
        </Select>,
      )}
      {renderTimeField(
        t("endTime"),
        <Select
          value={rangeEndTime}
          onValueChange={(time) => handleRangeTimeChange("end", time)}
          disabled={!rangeEndDate}
        >
          <SelectTrigger className={timeTriggerClassName}>
            <SelectValue placeholder="--:--">{rangeEndDate ? rangeEndTime : "--:--"}</SelectValue>
          </SelectTrigger>
          <SelectContent>{timeOptionItems}</SelectContent>
        </Select>,
      )}
    </div>
  ) : (
    renderTimeField(
      t("time"),
      <Select value={currentTime} onValueChange={handleTimeChange} disabled={!value}>
        <SelectTrigger className={timeTriggerClassName}>
          <SelectValue placeholder="--:--">{currentTime}</SelectValue>
        </SelectTrigger>
        <SelectContent>{timeOptionItems}</SelectContent>
      </Select>,
    )
  );

  const calendarTrigger = (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className={cn(
        "absolute top-1/2 right-1 z-10 size-7",
        "corner-s",
        "text-muted-foreground -translate-y-1/2",
      )}
      disabled={disabled}
      aria-label={t("select")}
    />
  );

  return (
    <Field id={inputId} invalid={Boolean(error)} className={className}>
      {label && <FieldLabel>{label}</FieldLabel>}
      <div className="relative">
        <FieldControl
          render={
            <Input
              ref={inputRef}
              value={displayedValue}
              title={fullWeekdayValue}
              onChange={(event) => {
                setInputValue(event.target.value);
                setIsEditing(true);
              }}
              onBlur={() => {
                setIsFocused(false);
                commitInput();
              }}
              onFocus={() => {
                setIsFocused(true);
                setIsEditing(false);
              }}
              onKeyDown={(event) => {
                // Enter commits and the field stays focused, on the editable text.
                if (event.key === "Enter") {
                  event.preventDefault();
                  commitInput();
                }
              }}
              placeholder={placeholder ?? t("naturalPlaceholder")}
              disabled={disabled}
              className={cn(
                "**:data-[slot=input]:pr-[calc(var(--space-xxl)*2)] py-xxs",
                inputClassName,
              )}
              nativeInput
            />
          }
        />
        {isFocused && isEditing && suggestions.length > 0 && (
          <div
            className={cn(
              "absolute left-0 right-0 top-[calc(100%+0.375rem)] z-30",
              "corner-m edge-s p-xs",
              "border-border bg-card text-foreground shadow-raised",
            )}
          >
            {suggestions.map((suggestion) => (
              <button
                key={`${suggestion.label}-${suggestion.date.toISOString()}`}
                type="button"
                className={cn(
                  "flex w-full items-center justify-between gap-l",
                  "corner-s px-m py-s",
                  "text-left text-body-m",
                  "hover:bg-accent",
                )}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => applySuggestion(suggestion)}
              >
                <span className="truncate">{suggestion.label}</span>
                <span className="text-muted-foreground shrink-0 text-body-s">
                  {formatStoreDate(suggestion.date, resolvedTimezone, "P HH:mm", formatLocale)}
                </span>
              </button>
            ))}
          </div>
        )}
        {isMobile ? (
          // A two-month grid anchored to a 28px trigger has nowhere to go on a
          // phone — it overflows the viewport and clips. A sheet owns the width.
          <Drawer open={isOpen} onOpenChange={setIsOpen} position="bottom">
            <DrawerTrigger render={calendarTrigger}>
              <CalendarIcon data-slot="icon" className="h-4 w-4" />
            </DrawerTrigger>
            <DrawerPopup showCloseButton>
              <DrawerHeader>
                <DrawerTitle>{range ? t("choosePeriod") : t("chooseDate")}</DrawerTitle>
              </DrawerHeader>
              <DrawerPanel className="space-y-l">
                {calendarElement}
                {timeControls && <div className="edge-t-s pt-l">{timeControls}</div>}
              </DrawerPanel>
              <DrawerFooter variant="bare">
                <Button
                  type="button"
                  onClick={() => {
                    setIsOpen(false);
                    onAutoClose?.();
                  }}
                >
                  {t("confirm")}
                </Button>
              </DrawerFooter>
            </DrawerPopup>
          </Drawer>
        ) : (
          <Popover open={isOpen} onOpenChange={setIsOpen}>
            <PopoverTrigger render={calendarTrigger}>
              <CalendarIcon data-slot="icon" className="h-4 w-4" />
            </PopoverTrigger>
            <PopoverContent
              sideOffset={12}
              className="w-auto p-zero *:data-[slot=popover-viewport]:py-zero "
              align="end"
            >
              {calendarElement}
              {timeControls && <div className="edge-t-s p-l">{timeControls}</div>}
            </PopoverContent>
          </Popover>
        )}
      </div>
      {description && (
        <FieldDescription id={`${hintId}-description`}>{description}</FieldDescription>
      )}
      <FieldError id={`${hintId}-error`} className="font-medium">
        {error}
      </FieldError>
    </Field>
  );
}

export function FormReservationDatePicker({
  onChange,
  ...props
}: Omit<ReservationDatePickerControlProps, "value" | "onChange" | "error"> & {
  onChange?: (date: Date | undefined) => void;
}) {
  const field = useFieldContext<Date | undefined>();
  const error = field.state.meta.errors[0];

  return (
    <ReservationDatePickerControl
      {...props}
      value={field.state.value}
      onChange={(date) => {
        field.handleChange(date);
        onChange?.(date);
      }}
      error={error ? getFieldError(error) : undefined}
    />
  );
}

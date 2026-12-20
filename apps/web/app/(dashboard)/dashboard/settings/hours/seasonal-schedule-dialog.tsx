"use client";

import { useEffect, useState } from "react";

import { format } from "date-fns";
import { Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";

import type { BusinessHours, SeasonalBusinessHours } from "@louez/types";
import {
  Alert,
  AlertDescription,
  Badge,
  Button,
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  Input,
  Label,
  Switch,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@louez/ui";
import { WarningIcon } from "@louez/ui/icons";
import { DAY_KEYS, generateTimeSlots } from "@louez/utils";

import { ReservationDatePickerControl } from "@/components/form/form-reservation-date-picker";

import { TimeSlotInput } from "./time-slot-input";

interface SeasonalScheduleDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialSeason: SeasonalBusinessHours | null;
  fallbackSchedule: BusinessHours["schedule"];
  onSave: (season: SeasonalBusinessHours) => void;
}

const TIME_SLOTS = generateTimeSlots("00:00", "23:30", 30);

const MAX_RANGES_PER_DAY = 4;

type TimeRange = BusinessHours["schedule"][0]["ranges"][number];

// A new slot starts an hour after the day's last one and lasts two hours, as in the weekly schedule.
const nextRangeAfter = (ranges: TimeRange[]): TimeRange => {
  const last = ranges[ranges.length - 1];
  const lastHour = last ? Number(last.closeTime.split(":")[0]) : 8;
  const openHour = Math.min(lastHour + 1, 22);
  const closeHour = Math.min(openHour + 2, 23);
  const pad = (hour: number) => `${String(hour).padStart(2, "0")}:00`;
  return { openTime: pad(openHour), closeTime: pad(closeHour) };
};

// A season's bounds are calendar days ("yyyy-MM-dd"), read and written as local dates.
const toDay = (value: string) => (value ? new Date(`${value}T00:00:00`) : undefined);
const fromDay = (date: Date | undefined) => (date ? format(date, "yyyy-MM-dd") : "");

const cloneSchedule = (schedule: BusinessHours["schedule"]): BusinessHours["schedule"] => ({
  0: { ...schedule[0], ranges: schedule[0].ranges.map((r) => ({ ...r })) },
  1: { ...schedule[1], ranges: schedule[1].ranges.map((r) => ({ ...r })) },
  2: { ...schedule[2], ranges: schedule[2].ranges.map((r) => ({ ...r })) },
  3: { ...schedule[3], ranges: schedule[3].ranges.map((r) => ({ ...r })) },
  4: { ...schedule[4], ranges: schedule[4].ranges.map((r) => ({ ...r })) },
  5: { ...schedule[5], ranges: schedule[5].ranges.map((r) => ({ ...r })) },
  6: { ...schedule[6], ranges: schedule[6].ranges.map((r) => ({ ...r })) },
});

/**
 * Dialog to create or edit a seasonal opening-hours schedule.
 */
export const SeasonalScheduleDialog = ({
  open,
  onOpenChange,
  initialSeason,
  fallbackSchedule,
  onSave,
}: SeasonalScheduleDialogProps) => {
  const t = useTranslations("dashboard.settings.businessHours");
  const tCommon = useTranslations("common");

  const [name, setName] = useState(initialSeason?.name ?? "");
  const [startDate, setStartDate] = useState(initialSeason?.startDate ?? "");
  const [endDate, setEndDate] = useState(initialSeason?.endDate ?? "");
  const [schedule, setSchedule] = useState<BusinessHours["schedule"]>(() =>
    cloneSchedule(initialSeason?.schedule ?? fallbackSchedule),
  );
  const [error, setError] = useState<string | null>(null);

  // An error answers the last attempt: editing a field clears it.
  useEffect(() => {
    setError(null);
  }, [name, startDate, endDate, schedule]);

  const updateDay = (
    dayKey: 0 | 1 | 2 | 3 | 4 | 5 | 6,
    updater: (day: BusinessHours["schedule"][0]) => BusinessHours["schedule"][0],
  ) => {
    setSchedule((current) => ({
      ...current,
      [dayKey]: updater(current[dayKey]),
    }));
  };

  const handleSave = () => {
    const trimmedName = name.trim();
    if (!trimmedName || !startDate || !endDate) {
      setError(t("seasonal.requiredFields"));
      return;
    }
    if (startDate > endDate) {
      setError(t("seasonal.invalidRange"));
      return;
    }
    for (const dayKey of DAY_KEYS) {
      const day = schedule[dayKey];
      const sorted = [...day.ranges].sort((a, b) => a.openTime.localeCompare(b.openTime));
      const overlaps = sorted.some((range, i) => i > 0 && range.openTime < sorted[i - 1].closeTime);
      if (
        day.isOpen &&
        (overlaps || day.ranges.some((range) => range.openTime >= range.closeTime))
      ) {
        setError(t("seasonal.invalidTimes"));
        return;
      }
    }
    setError(null);
    onSave({
      id: initialSeason?.id ?? crypto.randomUUID(),
      name: trimmedName,
      startDate,
      endDate,
      schedule,
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* Wide and without a sky banner: the dates side by side, the week in
          two columns. */}
      <DialogPopup className="max-w-4xl">
        <DialogHeader>
          <DialogTitle>
            {initialSeason ? t("seasonal.editTitle") : t("seasonal.addTitle")}
          </DialogTitle>
          <DialogDescription>{t("seasonal.dialogDescription")}</DialogDescription>
        </DialogHeader>

        <DialogPanel className="space-y-l">
          <div className="space-y-m">
            <Label htmlFor="seasonal-name">{t("seasonal.nameLabel")}</Label>
            <Input
              id="seasonal-name"
              maxLength={80}
              placeholder={t("seasonal.namePlaceholder")}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </div>

          {/* One two-month range for both bounds, like the closures. */}
          <div className="grid grid-cols-1 gap-xl sm:grid-cols-2">
            <ReservationDatePickerControl
              id="seasonal-start"
              label={t("seasonal.startDate")}
              showTime={false}
              value={toDay(startDate)}
              onChange={(date) => setStartDate(fromDay(date))}
              range={{
                role: "start",
                otherValue: toDay(endDate),
                onOtherChange: (date) => setEndDate(fromDay(date)),
              }}
            />
            <ReservationDatePickerControl
              id="seasonal-end"
              label={t("seasonal.endDate")}
              showTime={false}
              value={toDay(endDate)}
              onChange={(date) => setEndDate(fromDay(date))}
              range={{
                role: "end",
                otherValue: toDay(startDate),
                onOtherChange: (date) => setStartDate(fromDay(date)),
              }}
            />
          </div>

          {/* The week in two columns: each day, its name over its slots (up to
              four), so a day with several slots still fits its column. */}
          <div className="grid grid-cols-1 gap-x-xxl sm:grid-cols-2">
            {DAY_KEYS.map((dayKey) => {
              const day = schedule[dayKey];
              const dayLabel = t(`days.${dayKey}`);
              const setRange = (index: number, patch: Partial<TimeRange>) =>
                updateDay(dayKey, (current) => ({
                  ...current,
                  ranges: current.ranges.map((range, i) =>
                    i === index ? { ...range, ...patch } : range,
                  ),
                }));
              return (
                <div
                  key={dayKey}
                  className="border-border/70 flex min-w-0 flex-col gap-s border-b py-m"
                >
                  <div className="flex h-9 min-w-0 items-center justify-between gap-l">
                    <div className="flex min-w-0 items-center gap-l">
                      <Switch
                        aria-label={dayLabel}
                        checked={day.isOpen}
                        onCheckedChange={(checked) =>
                          updateDay(dayKey, (current) => ({
                            ...current,
                            isOpen: Boolean(checked),
                            ranges:
                              current.ranges.length > 0
                                ? current.ranges
                                : [{ openTime: "09:00", closeTime: "18:00" }],
                          }))
                        }
                      />
                      <span
                        className={`min-w-0 truncate text-body-m font-medium ${day.isOpen ? "" : "text-muted-foreground"}`}
                      >
                        {dayLabel}
                      </span>
                    </div>
                    {!day.isOpen && (
                      <Badge variant="secondary" className="w-fit">
                        {t("closed")}
                      </Badge>
                    )}
                  </div>

                  {day.isOpen ? (
                    <div className="flex min-w-0 flex-1 flex-col gap-m">
                      {day.ranges.map((range, rangeIndex) => (
                        <div key={rangeIndex} className="flex min-w-0 items-center gap-m">
                          <TimeSlotInput
                            value={range.openTime}
                            onChange={(val) => setRange(rangeIndex, { openTime: val })}
                            slots={TIME_SLOTS}
                            aria-label={`${dayLabel}, ${t("openTime")}`}
                            className="min-w-0 flex-1"
                          />
                          <span className="text-muted-foreground shrink-0 text-body-m" aria-hidden>
                            –
                          </span>
                          <TimeSlotInput
                            value={range.closeTime}
                            onChange={(val) => setRange(rangeIndex, { closeTime: val })}
                            slots={TIME_SLOTS}
                            aria-label={`${dayLabel}, ${t("closeTime")}`}
                            className="min-w-0 flex-1"
                          />
                          {day.ranges.length > 1 && (
                            <Tooltip>
                              <TooltipTrigger
                                render={
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    className="text-muted-foreground hover:text-destructive shrink-0"
                                    onClick={() =>
                                      updateDay(dayKey, (current) => ({
                                        ...current,
                                        ranges: current.ranges.filter((_, i) => i !== rangeIndex),
                                      }))
                                    }
                                    aria-label={t("removeRange")}
                                  />
                                }
                              >
                                <Trash2 className="size-4" />
                              </TooltipTrigger>
                              <TooltipContent>{t("removeRange")}</TooltipContent>
                            </Tooltip>
                          )}
                        </div>
                      ))}
                      {day.ranges.length < MAX_RANGES_PER_DAY && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="text-muted-foreground hover:text-foreground self-start"
                          onClick={() =>
                            updateDay(dayKey, (current) => ({
                              ...current,
                              ranges: [...current.ranges, nextRangeAfter(current.ranges)],
                            }))
                          }
                        >
                          <Plus className="size-4" />
                          {t("addRange")}
                        </Button>
                      )}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>

          {/* Under the fields, right above the button that raised it. */}
          {error ? (
            <Alert variant="error">
              <WarningIcon className="size-4" />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}
        </DialogPanel>

        <DialogFooter>
          <Button data-dismiss type="button" variant="outline" onClick={() => onOpenChange(false)}>
            {tCommon("cancel")}
          </Button>
          <Button type="button" onClick={handleSave}>
            {tCommon("save")}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
};

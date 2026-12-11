"use client";

import { useState } from "react";

import { useTranslations } from "next-intl";

import type { BusinessHours, SeasonalBusinessHours } from "@louez/types";
import {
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
} from "@louez/ui";
import { DAY_KEYS, generateTimeSlots } from "@louez/utils";

interface SeasonalScheduleDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialSeason: SeasonalBusinessHours | null;
  fallbackSchedule: BusinessHours["schedule"];
  onSave: (season: SeasonalBusinessHours) => void;
}

const TIME_SLOTS = generateTimeSlots("00:00", "23:30", 30);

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
      if (day.isOpen && day.ranges.some((range) => range.openTime >= range.closeTime)) {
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
      <DialogPopup className="max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {initialSeason ? t("seasonal.editTitle") : t("seasonal.addTitle")}
          </DialogTitle>
          <DialogDescription>{t("seasonal.dialogDescription")}</DialogDescription>
        </DialogHeader>

        <DialogPanel className="space-y-4">
          {error ? <p className="text-destructive text-sm">{error}</p> : null}

          <div className="grid gap-2">
            <Label htmlFor="seasonal-name">{t("seasonal.nameLabel")}</Label>
            <Input
              id="seasonal-name"
              maxLength={80}
              placeholder={t("seasonal.namePlaceholder")}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="seasonal-start">{t("seasonal.startDate")}</Label>
              <Input
                id="seasonal-start"
                type="date"
                value={startDate}
                onChange={(event) => setStartDate(event.target.value)}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="seasonal-end">{t("seasonal.endDate")}</Label>
              <Input
                id="seasonal-end"
                type="date"
                value={endDate}
                onChange={(event) => setEndDate(event.target.value)}
              />
            </div>
          </div>

          <div className="divide-y rounded-lg border">
            {DAY_KEYS.map((dayKey) => {
              const day = schedule[dayKey];
              const primaryRange = day.ranges[0] ?? { openTime: "09:00", closeTime: "18:00" };
              return (
                <div
                  key={dayKey}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                >
                  <div className="flex items-center gap-2.5">
                    <Switch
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
                    <span className="w-24 text-sm font-medium">{t(`days.${dayKey}`)}</span>
                  </div>

                  {day.isOpen ? (
                    <div className="flex items-center gap-1.5">
                      <Select
                        value={primaryRange.openTime}
                        onValueChange={(val) => {
                          if (!val) return;
                          updateDay(dayKey, (current) => ({
                            ...current,
                            ranges: [{ ...primaryRange, openTime: val }, ...current.ranges.slice(1)],
                          }));
                        }}
                      >
                        <SelectTrigger className="h-8 w-24">
                          <SelectValue>{primaryRange.openTime}</SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          {TIME_SLOTS.map((slot) => (
                            <SelectItem key={slot} value={slot} label={slot}>
                              {slot}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <span className="text-muted-foreground text-xs">–</span>
                      <Select
                        value={primaryRange.closeTime}
                        onValueChange={(val) => {
                          if (!val) return;
                          updateDay(dayKey, (current) => ({
                            ...current,
                            ranges: [{ ...primaryRange, closeTime: val }, ...current.ranges.slice(1)],
                          }));
                        }}
                      >
                        <SelectTrigger className="h-8 w-24">
                          <SelectValue>{primaryRange.closeTime}</SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          {TIME_SLOTS.map((slot) => (
                            <SelectItem key={slot} value={slot} label={slot}>
                              {slot}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  ) : (
                    <span className="text-muted-foreground text-xs">{t("closed")}</span>
                  )}
                </div>
              );
            })}
          </div>
        </DialogPanel>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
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

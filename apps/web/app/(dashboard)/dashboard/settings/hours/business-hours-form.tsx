"use client";

import { useCallback, useEffect, useState } from "react";

import { useRouter } from "next/navigation";

import { useStore } from "@tanstack/react-form";
import { useMutation } from "@tanstack/react-query";
import { type Locale, format, isValid, parseISO } from "date-fns";

import { Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";

import type {
  BusinessHours,
  ClosurePeriod,
  ClosureTimeMode,
  SeasonalBusinessHours,
  StoreSettings,
} from "@louez/types";
import { DisabledControlsProvider, toastManager } from "@louez/ui";
import { WarningIcon } from "@louez/ui/icons";
import { Button } from "@louez/ui";
import { Input } from "@louez/ui";
import { Label } from "@louez/ui";
import { Radio, RadioGroup } from "@louez/ui";
import { Switch } from "@louez/ui";
import { Tooltip, TooltipContent, TooltipTrigger } from "@louez/ui";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
  DialogTrigger,
} from "@louez/ui";
import { Alert, AlertDescription } from "@louez/ui";
import { Badge } from "@louez/ui";
import { Textarea } from "@louez/ui";
import {
  cn,
  getClosureTimeMode,
  isLegacyTimedClosure,
  normalizeDaySchedule,
} from "@louez/utils";
import {
  type BusinessHoursInput,
  businessHoursSchema,
  defaultBusinessHours,
} from "@louez/validations";

import { FloatingSaveBar } from "@/components/dashboard/floating-save-bar";
import { SettingsSection } from "@/components/dashboard/settings-section";
import { ReservationDatePickerControl } from "@/components/form/form-reservation-date-picker";
import { RootError } from "@/components/form/root-error";

import { DAY_KEYS, WEEK_DAYS, buildStoreDate, generateTimeSlots } from "@louez/utils";
import { formatStoreDate } from "@/lib/utils/store-date";

import { useAppForm } from "@/hooks/form/form";
import { useUnsavedChanges } from "@/hooks/form/use-unsaved-changes";
import { apiErrorKey } from "@/lib/orpc/errors";
import { orpc } from "@/lib/orpc/react";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { SeasonalSchedulesCard } from "./seasonal-schedules-card";
import { TimeSlotInput } from "./time-slot-input";

const MAX_RANGES_PER_DAY = 4;

/** A closure day as written, on its own calendar day; a date the store saved malformed shows as is. */
const formatClosureDay = (value: string, locale: Locale) => {
  const day = parseISO(value.slice(0, 10));
  return isValid(day) ? format(day, "dd MMM yyyy", { locale }) : value;
};

interface Store {
  id: string;
  settings: StoreSettings | null;
}

interface BusinessHoursFormProps {
  store: Store;
}

export function BusinessHoursForm({ store }: BusinessHoursFormProps) {
  const router = useRouter();
  const updateHours = useMutation(orpc.dashboard.settings.updateBusinessHours.mutationOptions());
  const tErrors = useTranslations("errors");
  const [closureDialogOpen, setClosureDialogOpen] = useState(false);
  const t = useTranslations("dashboard.settings.businessHours");
  const { dateFns: dateLocale } = useFormatLocale();
  const tCommon = useTranslations("common");

  const normalizeScheduleMap = (raw: BusinessHours["schedule"]) =>
    Object.fromEntries(
      Object.entries(raw).map(([key, value]) => [
        key,
        normalizeDaySchedule(value as unknown as Record<string, unknown>),
      ]),
    ) as BusinessHours["schedule"];

  // Normalize legacy format: stores that still have { openTime, closeTime }
  // at the day level (instead of ranges[]) need conversion for the form.
  const rawBusinessHours = store.settings?.businessHours || defaultBusinessHours;
  const businessHours = {
    ...rawBusinessHours,
    schedule: normalizeScheduleMap(rawBusinessHours.schedule),
    seasonalSchedules: (rawBusinessHours.seasonalSchedules ?? []).map((season) => ({
      ...season,
      schedule: normalizeScheduleMap(season.schedule),
    })),
  } as BusinessHoursInput;

  const [rootError, setRootError] = useState<string | null>(null);
  const form = useAppForm({
    defaultValues: businessHours,
    validators: { onSubmit: businessHoursSchema },
    onSubmit: async ({ value }) => {
      setRootError(null);
      const toNamedSchedule = (sched: BusinessHours["schedule"]) =>
        Object.fromEntries(
          WEEK_DAYS.map((name, day) => [name, sched[day as keyof typeof sched]]),
        ) as Record<(typeof WEEK_DAYS)[number], BusinessHours["schedule"][0]>;
      try {
        await updateHours.mutateAsync({
          enabled: value.enabled,
          schedule: toNamedSchedule(value.schedule),
          closurePeriods: value.closurePeriods,
          seasonalSchedules: (value.seasonalSchedules ?? []).map((season) => ({
            id: season.id,
            name: season.name,
            startDate: season.startDate,
            endDate: season.endDate,
            schedule: toNamedSchedule(season.schedule),
          })),
        });
      } catch (error) {
        const key = apiErrorKey(error);
        setRootError(key && tErrors.has(key) ? tErrors(key) : tErrors("generic"));
        return;
      }
      toastManager.add({ title: t("saved"), type: "success" });
      // Update the form baseline so isDirty becomes false
      form.options.defaultValues = value;
      form.reset();
      router.refresh();
    },
  });

  const { isDirty, changeCount } = useUnsavedChanges(form);

  const handleReset = useCallback(() => {
    form.reset();
  }, [form]);

  const isEnabled = useStore(form.store, (s) => s.values.enabled);

  const timeSlots = generateTimeSlots("00:00", "23:30", 30);
  const timezone = store.settings?.timezone;

  const addClosurePeriod = (data: Omit<ClosurePeriod, "id">) => {
    form.pushFieldValue("closurePeriods", {
      id: crypto.randomUUID(),
      ...data,
    });
    setClosureDialogOpen(false);
  };

  const removeClosurePeriod = (index: number) => {
    form.removeFieldValue("closurePeriods", index);
  };

  const closurePeriods = useStore(form.store, (s) => s.values.closurePeriods);
  const seasonalSchedules = useStore(form.store, (s) => s.values.seasonalSchedules ?? []);
  const currentSchedule = useStore(form.store, (s) => s.values.schedule);

  const handleAddSeason = (season: SeasonalBusinessHours) => {
    form.setFieldValue("seasonalSchedules", [...seasonalSchedules, season]);
  };

  const handleUpdateSeason = (index: number, season: SeasonalBusinessHours) => {
    const next = [...seasonalSchedules];
    next[index] = season;
    form.setFieldValue("seasonalSchedules", next);
  };

  const handleRemoveSeason = (index: number) => {
    form.setFieldValue(
      "seasonalSchedules",
      seasonalSchedules.filter((_, i) => i !== index),
    );
  };

  // The week and the closures apply only while the switch is on
  // (packages/utils business-hours.ts): they show only then, and keep their
  // values while it is off.
  return (
    <form.AppForm>
      <form.Form className="min-w-0 space-y-xl sm:space-y-xxl">
        <RootError error={rootError} />

        <SettingsSection>
          <form.AppField name="enabled">
            {(field) => (
              <field.Switch
                variant="row"
                label={t("enabledLabel")}
                description={isEnabled ? t("enabledOnDescription") : t("enabledOffDescription")}
              />
            )}
          </form.AppField>
        </SettingsSection>

        {/* Hours off: the week stays in view, greyed out and still (prod); the
            closures and seasons stay editable, since the storefront still lists
            upcoming closures (about page). */}
        <SettingsSection
          title={t("weeklySchedule")}
          description={t("weeklyScheduleDescription")}
          contentClassName={cn("*:py-3", !isEnabled && "pointer-events-none opacity-50")}
        >
          <DisabledControlsProvider disabled={!isEnabled}>
            {DAY_KEYS.map((dayKey) => (
              <DayScheduleRow
                key={dayKey}
                dayKey={dayKey}
                form={form}
                t={t}
                timeSlots={timeSlots}
              />
            ))}
          </DisabledControlsProvider>
        </SettingsSection>

        <SettingsSection
          title={t("closurePeriods")}
          description={t("closurePeriodsDescription")}
          action={
            <ClosurePeriodDialog
              open={closureDialogOpen}
              onOpenChange={setClosureDialogOpen}
              onAdd={addClosurePeriod}
              t={t}
              tCommon={tCommon}
              timezone={timezone}
            />
          }
        >
          {closurePeriods.length === 0 ? (
            <div className="space-y-xxs">
              <p className="text-body-m font-medium">{t("noClosure")}</p>
              <p className="text-muted-foreground text-body-m">{t("noClosureDescription")}</p>
            </div>
          ) : (
            closurePeriods.map((closure, index) => (
              <div key={closure.id} className="flex min-w-0 items-start justify-between gap-xl">
                <div className="min-w-0 space-y-xxs">
                  <p className="truncate text-body-m font-medium">{closure.name}</p>
                  <p className="text-muted-foreground text-body-m tabular-nums">
                    {formatClosureDay(closure.startDate, dateLocale)}
                    {getClosureTimeMode(closure) === "continuous" && ` ${closure.startTime}`}
                    {" – "}
                    {formatClosureDay(closure.endDate, dateLocale)}
                    {getClosureTimeMode(closure) === "continuous" && ` ${closure.endTime}`}
                    {/* Saved before the modes existed: its hours as prod listed them. */}
                    {isLegacyTimedClosure(closure)
                      ? ` · ${closure.startTime} – ${closure.endTime}`
                      : getClosureTimeMode(closure) === "daily" &&
                        ` · ${t("closureForm.dailyHours", { start: closure.startTime!, end: closure.endTime! })}`}
                  </p>
                  {closure.reason && (
                    <p className="text-muted-foreground text-body-m break-words">
                      {closure.reason}
                    </p>
                  )}
                </div>
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="text-muted-foreground hover:text-destructive -my-s shrink-0"
                        onClick={() => removeClosurePeriod(index)}
                        aria-label={t("deleteClosure")}
                      />
                    }
                  >
                    <Trash2 className="size-4" />
                  </TooltipTrigger>
                  <TooltipContent>{t("deleteClosure")}</TooltipContent>
                </Tooltip>
              </div>
            ))
          )}
        </SettingsSection>

        <SeasonalSchedulesCard
          seasons={seasonalSchedules}
          fallbackSchedule={currentSchedule}
          onAdd={handleAddSeason}
          onUpdate={handleUpdateSeason}
          onRemove={handleRemoveSeason}
        />

        <FloatingSaveBar
          isDirty={isDirty}
          changeCount={changeCount}
          isLoading={updateHours.isPending}
          onReset={handleReset}
        />
      </form.Form>
    </form.AppForm>
  );
}

// ---------------------------------------------------------------------------
// Day Schedule Row - supports multiple time ranges per day
// ---------------------------------------------------------------------------
function DayScheduleRow({
  dayKey,
  form,
  t,
  timeSlots,
}: {
  dayKey: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  form: any;
  t: ReturnType<typeof useTranslations>;
  timeSlots: string[];
}) {
  const schedule = useStore(form.store, (s: any) => s.values.schedule);
  const daySchedule = schedule[dayKey];
  const isOpen = daySchedule?.isOpen ?? false;
  const ranges = daySchedule?.ranges ?? [{ openTime: "09:00", closeTime: "18:00" }];

  const addRange = () => {
    if (ranges.length >= MAX_RANGES_PER_DAY) return;

    // Compute a sensible default: start 1h after last close, end 2h later.
    // Clamp to valid hours and ensure open < close.
    const lastRange = ranges[ranges.length - 1];
    const [lastHour] = lastRange.closeTime.split(":").map(Number);
    const openHour = Math.min(lastHour + 1, 22);
    const closeHour = Math.min(openHour + 2, 23);

    form.pushFieldValue(`schedule.${dayKey}.ranges`, {
      openTime: `${openHour.toString().padStart(2, "0")}:00`,
      closeTime: `${closeHour.toString().padStart(2, "0")}:00`,
    });
  };

  const removeRange = (index: number) => {
    if (ranges.length <= 1) return;
    form.removeFieldValue(`schedule.${dayKey}.ranges`, index);
  };

  const dayLabel = t(`days.${dayKey}`);
  const isOpenId = `business-hours-day-${dayKey}-open`;

  return (
    <div className="min-w-0">
      {/* A closed day stays on one line, "Fermé" beside its name, at every width. */}
      <div
        className={`flex min-w-0 gap-l ${isOpen ? "flex-col @md/section:flex-row @md/section:items-start" : "flex-row items-center"}`}
      >
        <div className="flex h-9 min-w-0 items-center gap-l @md/section:w-36 @md/section:shrink-0">
          <form.Field name={`schedule.${dayKey}.isOpen` as any}>
            {(field: any) => (
              // Named by the day: the label's `for` reaches Base UI's hidden
              // input, not the switch itself.
              <Switch
                id={isOpenId}
                aria-labelledby={`${isOpenId}-label`}
                checked={field.state.value}
                onCheckedChange={(checked) => field.handleChange(checked)}
              />
            )}
          </form.Field>
          <Label
            id={`${isOpenId}-label`}
            htmlFor={isOpenId}
            className={`min-w-0 truncate text-body-m font-medium ${!isOpen ? "text-muted-foreground" : ""}`}
          >
            {dayLabel}
          </Label>
        </div>

        {isOpen ? (
          <div className="flex min-w-0 flex-1 flex-col gap-m">
            {ranges.map((_range: { openTime: string; closeTime: string }, rangeIndex: number) => (
              <div key={rangeIndex} className="flex min-w-0 items-center gap-m">
                <form.Field name={`schedule.${dayKey}.ranges[${rangeIndex}].openTime` as any}>
                  {(field: any) => (
                    <TimeSlotInput
                      value={field.state.value}
                      onChange={(value) => field.handleChange(value)}
                      slots={timeSlots}
                      aria-label={`${dayLabel}, ${t("openTime")}`}
                      className="min-w-0 flex-1 @md/section:w-28 @md/section:flex-none"
                    />
                  )}
                </form.Field>
                <span className="text-muted-foreground shrink-0 text-body-m" aria-hidden>
                  –
                </span>
                <form.Field name={`schedule.${dayKey}.ranges[${rangeIndex}].closeTime` as any}>
                  {(field: any) => (
                    <TimeSlotInput
                      value={field.state.value}
                      onChange={(value) => field.handleChange(value)}
                      slots={timeSlots}
                      aria-label={`${dayLabel}, ${t("closeTime")}`}
                      className="min-w-0 flex-1 @md/section:w-28 @md/section:flex-none"
                    />
                  )}
                </form.Field>
                {ranges.length > 1 && (
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="text-muted-foreground hover:text-destructive shrink-0"
                          onClick={() => removeRange(rangeIndex)}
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
            {ranges.length < MAX_RANGES_PER_DAY && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-muted-foreground hover:text-foreground self-start"
                onClick={addRange}
              >
                <Plus className="size-4" />
                {t("addRange")}
              </Button>
            )}
          </div>
        ) : (
          <div className="flex h-9 items-center">
            <Badge variant="secondary" className="w-fit">
              {t("closed")}
            </Badge>
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Closure Period Dialog
// ---------------------------------------------------------------------------
function ClosurePeriodDialog({
  open,
  onOpenChange,
  onAdd,
  t,
  tCommon,
  timezone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAdd: (data: Omit<ClosurePeriod, "id">) => void;
  t: ReturnType<typeof useTranslations>;
  tCommon: ReturnType<typeof useTranslations>;
  timezone?: string;
}) {
  const tValidation = useTranslations("validation");
  const { intl: formatLocale } = useFormatLocale();
  const [name, setName] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [timeMode, setTimeMode] = useState<ClosureTimeMode>("continuous");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");

  // An error answers the last attempt: editing a field clears it.
  useEffect(() => {
    setError("");
  }, [name, startDate, endDate, startTime, endTime, timeMode]);

  // Dates picked without touching the time (midnight to midnight, or to the
  // picker's last slot) mean whole days: no hours to read.
  const hasHours =
    Boolean(startTime && endTime) &&
    !(startTime === "00:00" && (endTime === "00:00" || endTime >= "23:30"));
  // On a single day both readings close the same hours: only ask across several days.
  const asksTimeMode = hasHours && Boolean(startDate && endDate) && startDate !== endDate;

  const getClosureDateValue = (date: string, time: string) => {
    if (!date) return undefined;

    return buildStoreDate(new Date(`${date}T00:00:00`), time || "00:00", timezone);
  };

  const handleStartDateChange = (date: Date | undefined) => {
    if (!date) {
      setStartDate("");
      setStartTime("");
      return;
    }

    setStartDate(formatStoreDate(date, timezone, "yyyy-MM-dd", formatLocale));
    setStartTime(formatStoreDate(date, timezone, "TIME_ONLY", formatLocale));
  };

  const handleEndDateChange = (date: Date | undefined) => {
    if (!date) {
      setEndDate("");
      setEndTime("");
      return;
    }

    setEndDate(formatStoreDate(date, timezone, "yyyy-MM-dd", formatLocale));
    setEndTime(formatStoreDate(date, timezone, "TIME_ONLY", formatLocale));
  };

  const handleSubmit = () => {
    if (!name || !startDate || !endDate) {
      setError(tValidation("requiredFields"));
      return;
    }

    if (new Date(startDate) > new Date(endDate)) {
      setError(tValidation("endDateBeforeStart"));
      return;
    }

    if ((startTime && !endTime) || (!startTime && endTime)) {
      setError(t("closureForm.timeRangeRequired"));
      return;
    }

    const daily = asksTimeMode && timeMode === "daily";
    const endsAfterStart = daily
      ? startTime < endTime
      : `${startDate}T${startTime}` < `${endDate}T${endTime}`;
    if (hasHours && !endsAfterStart) {
      setError(t(daily ? "closureForm.dailyEndAfterStart" : "errors.endAfterStart"));
      return;
    }

    onAdd({
      name,
      startDate,
      endDate,
      ...(hasHours ? { startTime, endTime, timeMode: asksTimeMode ? timeMode : "continuous" } : {}),
      reason: reason || undefined,
    });

    // Reset form
    setName("");
    setStartDate("");
    setEndDate("");
    setStartTime("");
    setEndTime("");
    setTimeMode("continuous");
    setReason("");
    setError("");
  };

  const handleOpenChange = (isOpen: boolean) => {
    if (!isOpen) {
      setName("");
      setStartDate("");
      setEndDate("");
      setStartTime("");
      setEndTime("");
      setTimeMode("continuous");
      setReason("");
      setError("");
    }
    onOpenChange(isOpen);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger render={<Button type="button" variant="outline" />}>
        <Plus className="h-4 w-4" />
        {t("addClosure")}
      </DialogTrigger>
      <DialogPopup className="max-w-3xl">
        {/* No sky banner: a short form, it opens straight on its fields. */}
        <DialogHeader>
          <DialogTitle>{t("closureForm.title")}</DialogTitle>
          <DialogDescription>{t("closurePeriodsDescription")}</DialogDescription>
        </DialogHeader>

        <DialogPanel className="space-y-l">
          <div className="space-y-m">
            <Label htmlFor="closure-name">{t("closureForm.name")} *</Label>
            <Input
              id="closure-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t("closureForm.namePlaceholder")}
            />
          </div>

          <div className="grid grid-cols-1 gap-xl sm:grid-cols-2">
            {/* Both fields open one two-month range: the first click sets the
                start, the second the end, then both times. */}
            <ReservationDatePickerControl
              id="closure-start-date"
              value={getClosureDateValue(startDate, startTime)}
              onChange={handleStartDateChange}
              range={{
                role: "start",
                otherValue: getClosureDateValue(endDate, endTime),
                onOtherChange: handleEndDateChange,
              }}
              label={`${t("closureForm.startDate")} *`}
              minTime="00:00"
              maxTime="23:59"
              timeStep={30}
              defaultTime="00:00"
              timezone={timezone}
            />
            <ReservationDatePickerControl
              id="closure-end-date"
              value={getClosureDateValue(endDate, endTime)}
              onChange={handleEndDateChange}
              range={{
                role: "end",
                otherValue: getClosureDateValue(startDate, startTime),
                onOtherChange: handleStartDateChange,
              }}
              label={`${t("closureForm.endDate")} *`}
              minTime="00:00"
              maxTime="23:59"
              timeStep={30}
              defaultTime="23:30"
              referenceDate={getClosureDateValue(startDate, startTime)}
              disabledDates={(date) => {
                const start = getClosureDateValue(startDate, startTime);
                if (!start) return false;

                const startDay = new Date(start);
                startDay.setHours(0, 0, 0, 0);
                return date < startDay;
              }}
              timezone={timezone}
            />
          </div>

          {asksTimeMode && (
            <RadioGroup
              aria-label={t("closureForm.timeModeLabel")}
              value={timeMode}
              onValueChange={(value) => setTimeMode(value as ClosureTimeMode)}
              className="gap-m"
            >
              {(["continuous", "daily"] as const).map((mode) => (
                <Label key={mode} className="flex cursor-pointer items-center gap-m font-normal">
                  <Radio value={mode} />
                  {mode === "continuous"
                    ? t("closureForm.timeModeContinuous")
                    : t("closureForm.timeModeDaily", { start: startTime, end: endTime })}
                </Label>
              ))}
            </RadioGroup>
          )}

          <div className="space-y-m">
            <Label htmlFor="closure-reason">{t("closureForm.reason")}</Label>
            <Textarea
              id="closure-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={t("closureForm.reasonPlaceholder")}
              rows={2}
            />
          </div>

          {/* Under the fields, right above the button that raised it. */}
          {error && (
            <Alert variant="error">
              <WarningIcon className="h-4 w-4" />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
        </DialogPanel>

        <DialogFooter>
          <Button
            data-dismiss
            type="button"
            variant="outline"
            onClick={() => handleOpenChange(false)}
          >
            {tCommon("cancel")}
          </Button>
          <Button type="button" onClick={handleSubmit}>
            {t("closureForm.add")}
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

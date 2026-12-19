"use client";

import { useId } from "react";

import { useTranslations } from "next-intl";

import { RadioCard, RadioCardGroup, RadioCardTitle } from "@louez/ui/components/radio-card";

import { DateRangePicker } from "@/components/ui/date-range-picker";
import type { DayRange } from "@/lib/utils/util.day-range";

import { EXPORT_MAX_DAYS, PERIOD_PRESETS, type PeriodPreset } from "./export-kinds";

interface ExportPeriodBarProps {
  preset: PeriodPreset | null;
  range: DayRange;
  today: string;
  onPresetChange: (preset: PeriodPreset) => void;
  onRangeChange: (range: DayRange) => void;
}

const isPreset = (value: unknown): value is PeriodPreset =>
  PERIOD_PRESETS.some((preset) => preset === value);

/**
 * The one period every dated export uses: a few shortcuts, and the days
 * themselves in the calendar (another pick leaves the shortcuts unselected).
 */
export const ExportPeriodBar = ({
  preset,
  range,
  today,
  onPresetChange,
  onRangeChange,
}: ExportPeriodBarProps) => {
  const t = useTranslations("dashboard.settings.export.period");
  const labelId = useId();
  return (
    <div className="bg-muted flex flex-wrap items-center gap-m corner-xl p-l">
      <p id={labelId} className="text-body-m font-medium">
        {t("label")}
      </p>
      <RadioCardGroup
        value={preset ?? ""}
        onValueChange={(value) => {
          if (isPreset(value)) onPresetChange(value);
        }}
        density="pill"
        aria-labelledby={labelId}
      >
        {PERIOD_PRESETS.map((value) => (
          <RadioCard key={value} value={value} className="bg-background">
            <RadioCardTitle>{t(`presets.${value}`)}</RadioCardTitle>
          </RadioCard>
        ))}
      </RadioCardGroup>
      <DateRangePicker
        value={range}
        onChange={onRangeChange}
        today={today}
        // No upper limit, as in prod: the contracts export filters on the
        // reservations' start, so upcoming ones are exportable (the others
        // filter on creation and simply find nothing in the future).
        maxDays={EXPORT_MAX_DAYS}
        align="end"
        aria-label={t("label")}
        className="bg-background ms-auto max-sm:w-full"
      />
    </div>
  );
};

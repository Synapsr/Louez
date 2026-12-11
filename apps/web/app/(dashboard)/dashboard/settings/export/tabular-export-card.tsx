"use client";

import { useId, useState } from "react";
import { useTranslations } from "next-intl";

import {
  Button,
  Label,
  RadioGroup,
  RadioGroupItem,
  Switch,
  toastManager,
} from "@louez/ui";
import { DownloadIcon } from "@louez/ui/icons";

import { SettingsRow, SettingsSection } from "@/components/dashboard/settings-section";
import { DateTimePicker } from "@/components/ui/date-time-picker";
import {
  formatExportCalendarDate,
  isExportDateRangeWithinLimit,
  isValidExportDateRange,
} from "@/lib/export/date-range";
import { triggerExportDownload } from "@/lib/export/download";
import type { ExportFormat, ExportType } from "@/lib/export/types";

interface TabularExportCardProps {
  type: ExportType;
  title: string;
  description: string;
  buttonLabel: string;
  showDateRange: boolean;
  /** The period narrows the export; left empty, everything is exported. */
  dateRangeOptional?: boolean;
  /** What the period filters on, and its limits. */
  dateRangeHint?: string;
  /** Data the export leaves out unless the merchant ticks this box. */
  sensitiveOptIn?: { label: string; warning: string };
  timezone?: string;
}

export const TabularExportCard = ({
  type,
  title,
  description,
  buttonLabel,
  showDateRange,
  dateRangeOptional = false,
  dateRangeHint,
  sensitiveOptIn,
  timezone,
}: TabularExportCardProps) => {
  const t = useTranslations("dashboard.settings.export");
  const [format, setFormat] = useState<ExportFormat>("csv");
  const [startDate, setStartDate] = useState<Date | undefined>(undefined);
  const [endDate, setEndDate] = useState<Date | undefined>(undefined);
  const [includeSensitive, setIncludeSensitive] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const fieldId = useId();

  const handleExport = async () => {
    const isRangeIncomplete = dateRangeOptional
      ? Boolean(startDate) !== Boolean(endDate)
      : !startDate || !endDate;
    if (showDateRange && isRangeIncomplete) {
      toastManager.add({ title: t("errors.dateRequired"), type: "error" });
      return;
    }

    const startDateValue = startDate ? formatExportCalendarDate(startDate, timezone) : undefined;
    const endDateValue = endDate ? formatExportCalendarDate(endDate, timezone) : undefined;

    if (showDateRange && startDateValue && endDateValue) {
      if (!isValidExportDateRange(startDateValue, endDateValue)) {
        toastManager.add({ title: t("errors.invalidDateRange"), type: "error" });
        return;
      }

      if (!isExportDateRangeWithinLimit(startDateValue, endDateValue)) {
        toastManager.add({ title: t("errors.maxRange"), type: "error" });
        return;
      }
    }

    setIsExporting(true);

    try {
      const params = new URLSearchParams({ type, format });
      if (startDateValue) params.set("startDate", startDateValue);
      if (endDateValue) params.set("endDate", endDateValue);
      if (sensitiveOptIn && includeSensitive) params.set("includeSensitive", "true");

      const response = await fetch(`/api/export?${params.toString()}`);
      if (!response.ok) throw new Error(response.statusText);

      await triggerExportDownload(response, `export.${format}`);
    } catch {
      toastManager.add({ title: t("errors.exportFailed"), type: "error" });
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <SettingsSection title={title} description={description} collapsible>
      {showDateRange && (
        <SettingsRow
          layout="stack"
          label={t("dateRange.label")}
          description={dateRangeHint}
          control={
            <div className="grid gap-l @md/section:grid-cols-2 @md/section:gap-xl">
              <div className="space-y-s" role="group" aria-labelledby={`${fieldId}-start`}>
                <Label id={`${fieldId}-start`} className="text-muted-foreground font-regular">
                  {t("dateRange.startDate")}
                </Label>
                <DateTimePicker
                  date={startDate}
                  setDate={setStartDate}
                  showTime={false}
                  timezone={timezone}
                />
              </div>
              <div className="space-y-s" role="group" aria-labelledby={`${fieldId}-end`}>
                <Label id={`${fieldId}-end`} className="text-muted-foreground font-regular">
                  {t("dateRange.endDate")}
                </Label>
                <DateTimePicker
                  date={endDate}
                  setDate={setEndDate}
                  showTime={false}
                  timezone={timezone}
                />
              </div>
            </div>
          }
        />
      )}

      {sensitiveOptIn && (
        <SettingsRow
          layout="inline"
          label={sensitiveOptIn.label}
          description={sensitiveOptIn.warning}
          htmlFor={`${fieldId}-sensitive`}
          labelId={`${fieldId}-sensitive-label`}
          control={
            <Switch
              id={`${fieldId}-sensitive`}
              aria-labelledby={`${fieldId}-sensitive-label`}
              checked={includeSensitive}
              onCheckedChange={(checked) => setIncludeSensitive(checked)}
            />
          }
        />
      )}

      <SettingsRow
        label={t("format.label")}
        labelId={`${fieldId}-format`}
        control={
          <RadioGroup
            value={format}
            onValueChange={(value) => setFormat(value as ExportFormat)}
            aria-labelledby={`${fieldId}-format`}
            className="flex flex-row flex-wrap gap-x-xxl gap-y-m @md/section:justify-end"
          >
            <div className="flex min-h-6 items-center gap-m">
              <RadioGroupItem value="csv" id={`${fieldId}-csv`} />
              <Label htmlFor={`${fieldId}-csv`} className="cursor-pointer font-regular">
                {t("format.csv")}
              </Label>
            </div>
            <div className="flex min-h-6 items-center gap-m">
              <RadioGroupItem value="json" id={`${fieldId}-json`} />
              <Label htmlFor={`${fieldId}-json`} className="cursor-pointer font-regular">
                {t("format.json")}
              </Label>
            </div>
          </RadioGroup>
        }
      />

      <div>
        <Button
          onClick={handleExport}
          isPending={isExporting}
          pendingContent={t("exporting")}
          className="w-full @md/section:w-auto"
        >
          <DownloadIcon className="mr-m h-4 w-4" />
          {buttonLabel}
        </Button>
      </div>
    </SettingsSection>
  );
};

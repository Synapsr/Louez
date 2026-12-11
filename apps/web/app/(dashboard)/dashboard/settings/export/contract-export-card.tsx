"use client";

import { useId, useState } from "react";
import { useLocale, useTranslations } from "next-intl";

import { Button, Checkbox, Label, toastManager } from "@louez/ui";
import { DownloadIcon } from "@louez/ui/icons";
import type { ReservationStatus } from "@louez/validations";

import { SettingsRow, SettingsSection } from "@/components/dashboard/settings-section";
import { DateTimePicker } from "@/components/ui/date-time-picker";
import {
  formatExportCalendarDate,
  isExportDateRangeWithinLimit,
  isValidExportDateRange,
} from "@/lib/export/date-range";
import { triggerExportDownload } from "@/lib/export/download";
import { contractExportStatuses } from "@/lib/export/types";

interface ContractExportCardProps {
  timezone?: string;
}

export const ContractExportCard = ({ timezone }: ContractExportCardProps) => {
  const t = useTranslations("dashboard");
  const locale = useLocale();
  const [startDate, setStartDate] = useState<Date | undefined>(undefined);
  const [endDate, setEndDate] = useState<Date | undefined>(undefined);
  const [selectedStatuses, setSelectedStatuses] = useState<Set<ReservationStatus>>(
    () => new Set(contractExportStatuses),
  );
  const [isExporting, setIsExporting] = useState(false);
  const fieldId = useId();

  const allStatusesSelected = selectedStatuses.size === contractExportStatuses.length;
  const someStatusesSelected = selectedStatuses.size > 0 && !allStatusesSelected;

  const toggleStatus = (status: ReservationStatus) => {
    setSelectedStatuses((current) => {
      const next = new Set(current);
      if (next.has(status)) next.delete(status);
      else next.add(status);
      return next;
    });
  };

  const toggleAllStatuses = () => {
    setSelectedStatuses(
      allStatusesSelected ? new Set<ReservationStatus>() : new Set(contractExportStatuses),
    );
  };

  const handleExport = async () => {
    if (!startDate || !endDate) {
      toastManager.add({
        title: t("settings.export.errors.dateRequired"),
        type: "error",
      });
      return;
    }

    const startDateValue = formatExportCalendarDate(startDate, timezone);
    const endDateValue = formatExportCalendarDate(endDate, timezone);

    if (!isValidExportDateRange(startDateValue, endDateValue)) {
      toastManager.add({
        title: t("settings.export.errors.invalidDateRange"),
        type: "error",
      });
      return;
    }

    if (!isExportDateRangeWithinLimit(startDateValue, endDateValue)) {
      toastManager.add({ title: t("settings.export.errors.maxRange"), type: "error" });
      return;
    }

    if (selectedStatuses.size === 0) {
      toastManager.add({
        title: t("settings.export.errors.statusRequired"),
        type: "error",
      });
      return;
    }

    setIsExporting(true);

    try {
      const params = new URLSearchParams({
        startDate: startDateValue,
        endDate: endDateValue,
        locale: locale === "en" ? "en" : "fr",
      });
      for (const status of contractExportStatuses) {
        if (selectedStatuses.has(status)) params.append("status", status);
      }

      const response = await fetch(`/api/export/contracts?${params.toString()}`);
      if (!response.ok) {
        if (response.status === 404) {
          toastManager.add({
            title: t("settings.export.errors.noContracts"),
            type: "info",
          });
          return;
        }
        throw new Error(response.statusText);
      }

      await triggerExportDownload(response, "contracts.zip");
    } catch {
      toastManager.add({
        title: t("settings.export.errors.exportFailed"),
        type: "error",
      });
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <SettingsSection
      collapsible
      title={t("settings.export.contracts.title")}
      description={t("settings.export.contracts.description")}
    >
      <SettingsRow
        layout="stack"
        label={t("settings.export.dateRange.label")}
        description={t("settings.export.contracts.dateRangeHint")}
        control={
          <div className="grid gap-l @md/section:grid-cols-2 @md/section:gap-xl">
            <div className="space-y-s" role="group" aria-labelledby={`${fieldId}-start`}>
              <Label id={`${fieldId}-start`} className="text-muted-foreground font-regular">
                {t("settings.export.dateRange.startDate")}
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
                {t("settings.export.dateRange.endDate")}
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

      <SettingsRow
        layout="stack"
        label={t("settings.export.contracts.statusesLabel")}
        labelId={`${fieldId}-statuses`}
        control={
          <div className="space-y-m">
            <Label className="text-muted-foreground flex min-h-6 w-fit cursor-pointer items-center gap-m font-regular">
              <Checkbox
                checked={allStatusesSelected}
                indeterminate={someStatusesSelected}
                onCheckedChange={toggleAllStatuses}
              />
              {allStatusesSelected
                ? t("settings.export.contracts.clearAll")
                : t("settings.export.contracts.selectAll")}
            </Label>
            <div
              role="group"
              aria-labelledby={`${fieldId}-statuses`}
              className="grid grid-cols-2 gap-x-xl gap-y-xs @lg/section:grid-cols-4"
            >
              {contractExportStatuses.map((status) => (
                <Label
                  key={status}
                  className="flex min-h-10 cursor-pointer items-center gap-m font-regular @md/section:min-h-8"
                >
                  <Checkbox
                    checked={selectedStatuses.has(status)}
                    onCheckedChange={() => toggleStatus(status)}
                  />
                  <span className="min-w-0">{t(`calendar.status.${status}`)}</span>
                </Label>
              ))}
            </div>
          </div>
        }
      />

      <div>
        <Button
          onClick={handleExport}
          isPending={isExporting}
          pendingContent={t("settings.export.contracts.exporting")}
          className="w-full @md/section:w-auto"
        >
          <DownloadIcon className="mr-m h-4 w-4" />
          {t("settings.export.contracts.button")}
        </Button>
      </div>
    </SettingsSection>
  );
};

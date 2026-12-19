"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@louez/ui";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@louez/ui";
import { SegmentedControl, SegmentedControlItem } from "@louez/ui/components/segmented-control";
import { RefreshCw } from "lucide-react";
import { cn } from "@louez/utils";

export type Period = "7d" | "30d" | "90d" | "6m" | "12m";

interface MultiStorePeriodFilterProps {
  className?: string;
  value?: Period;
  onChange?: (period: Period) => void;
}

export function MultiStorePeriodFilter({
  className,
  value,
  onChange,
}: MultiStorePeriodFilterProps) {
  const t = useTranslations("dashboard.analytics");
  const tStatistics = useTranslations("dashboard.statistics");
  const router = useRouter();
  const searchParams = useSearchParams();
  const currentPeriod = value ?? ((searchParams.get("period") as Period) || "30d");

  const periods: { value: Period; label: string }[] = [
    { value: "7d", label: t("period.7d") },
    { value: "30d", label: t("period.30d") },
    { value: "90d", label: t("period.90d") },
    { value: "6m", label: t("period.6m") },
    { value: "12m", label: t("period.12m") },
  ];

  const handlePeriodChange = (value: Period) => {
    if (onChange) {
      onChange(value);
      return;
    }
    const params = new URLSearchParams(searchParams.toString());
    params.set("period", value);
    router.push(`/multi-store?${params.toString()}`);
  };

  const handleRefresh = () => {
    if (onChange) {
      onChange(currentPeriod);
      return;
    }
    router.refresh();
  };

  return (
    <div className={cn("flex items-center gap-m", className)}>
      {/* Quick periods (desktop): the segmented control of Analyses */}
      <SegmentedControl
        aria-label={tStatistics("period")}
        className="hidden md:inline-grid"
        value={currentPeriod}
        onValueChange={handlePeriodChange}
      >
        {periods.map((period) => (
          <SegmentedControlItem
            key={period.value}
            data-demo-period={period.value}
            value={period.value}
          >
            {period.label}
          </SegmentedControlItem>
        ))}
      </SegmentedControl>

      {/* Select (mobile) */}
      <div className="min-w-0 flex-1 sm:w-[140px] sm:flex-none md:hidden">
        <Select
          modal={onChange ? false : undefined}
          value={currentPeriod}
          onValueChange={(v) => {
            const period = periods.find((period) => period.value === v);
            if (period) handlePeriodChange(period.value);
          }}
        >
          <SelectTrigger aria-label={tStatistics("period")} className="w-full">
            <SelectValue>{periods.find((p) => p.value === currentPeriod)?.label}</SelectValue>
          </SelectTrigger>
          <SelectContent finalFocus={onChange ? false : undefined}>
            {periods.map((period) => (
              <SelectItem key={period.value} value={period.value} label={period.label}>
                {period.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Refresh button */}
      <Button variant="outline" size="icon" onClick={handleRefresh} className="shrink-0">
        <RefreshCw className="h-4 w-4" />
        <span className="sr-only">{t("refresh")}</span>
      </Button>
    </div>
  );
}

"use client";

import { useState, useTransition } from "react";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";

import {
  Button,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@louez/ui";
import { SegmentedControl, SegmentedControlItem } from "@louez/ui/components/segmented-control";
import { cn } from "@louez/utils";

import { useAnalyticsTransition } from "./analytics-layout-content";
import { parsePeriod, type Period, PERIODS } from "./period";

interface UnifiedPeriodFilterProps {
  className?: string;
  period?: Period;
  /** Supplied by local previews; period changes and refresh stay off the router. */
  onPeriodChange?: (period: Period) => void;
}

export const UnifiedPeriodFilter = ({
  className,
  period,
  onPeriodChange,
}: UnifiedPeriodFilterProps) => {
  const t = useTranslations("dashboard.analytics");
  const tStatistics = useTranslations("dashboard.statistics");
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const urlPeriod = period ?? parsePeriod(searchParams.get("period") ?? undefined);
  // The layout's transition when there is one (it dims the figures), else our own.
  const [isOwnPending, startOwnTransition] = useTransition();
  const layoutTransition = useAnalyticsTransition();
  const isPending = layoutTransition?.isPending ?? isOwnPending;
  const startTransition = layoutTransition?.startTransition ?? startOwnTransition;
  // The chosen period shows as active at once, while its page is still loading.
  // (Plain state, set outside the transition: `useOptimistic` held the
  // router's navigation from ever committing.)
  const [requestedPeriod, setRequestedPeriod] = useState<Period | null>(null);
  const currentPeriod = isPending && requestedPeriod ? requestedPeriod : urlPeriod;
  // Refresh spins until the refreshed page has arrived.
  const [isRefreshing, startRefresh] = useTransition();

  const periods = PERIODS.map((value) => ({ value, label: t(`period.${value}`) }));

  const handlePeriodChange = (value: Period) => {
    if (onPeriodChange) {
      onPeriodChange(value);
      return;
    }
    const params = new URLSearchParams(searchParams.toString());
    params.set("period", value);
    // The filter lives in the shared layout, so it has to stay on whichever
    // analytics sub-page is currently open.
    setRequestedPeriod(value);
    startTransition(() => {
      router.push(`${pathname}?${params.toString()}`);
    });
  };

  const handleRefresh = () => {
    if (onPeriodChange) {
      onPeriodChange(currentPeriod);
      return;
    }
    // Both transitions: the icon spins here and the figures dim below.
    startRefresh(() => {
      startTransition(() => router.refresh());
    });
  };

  return (
    <div className={cn("flex items-center gap-m", className)}>
      {/* Segmented control (desktop): the chosen period is the white pill of
          the strip, ink being kept for actions. */}
      <SegmentedControl
        aria-label={tStatistics("period")}
        className="hidden md:inline-grid"
        value={currentPeriod}
        onValueChange={handlePeriodChange}
      >
        {periods.map((period) => (
          <SegmentedControlItem
            key={period.value}
            data-analytics-period={period.value}
            value={period.value}
          >
            {period.label}
          </SegmentedControlItem>
        ))}
      </SegmentedControl>

      {/* Select (mobile) */}
      <Select
        value={currentPeriod}
        modal={onPeriodChange ? false : undefined}
        onValueChange={(value) => {
          const nextPeriod = PERIODS.find((period) => period === value);
          if (nextPeriod) handlePeriodChange(nextPeriod);
        }}
      >
        {/* A combobox takes no name from its value: « Période » names it (WCAG 4.1.2). */}
        <SelectTrigger aria-label={tStatistics("period")} className="flex-1 md:hidden">
          <SelectValue>
            {periods.find((period) => period.value === currentPeriod)?.label}
          </SelectValue>
        </SelectTrigger>
        <SelectContent finalFocus={onPeriodChange ? false : undefined}>
          {periods.map((period) => (
            <SelectItem key={period.value} value={period.value} label={period.label}>
              {period.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              variant="outline"
              size="icon"
              onClick={handleRefresh}
              aria-label={t("refresh")}
              aria-busy={isRefreshing}
            />
          }
        >
          <RefreshCw className={cn(isRefreshing && "animate-spin")} />
        </TooltipTrigger>
        <TooltipContent>{t("refresh")}</TooltipContent>
      </Tooltip>
    </div>
  );
};

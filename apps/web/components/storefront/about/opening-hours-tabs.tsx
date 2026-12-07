"use client";

import { useTranslations } from "next-intl";

import { Badge, Tabs, TabsList, TabsPanel, TabsTab } from "@louez/ui";
import { cn } from "@louez/utils";

import type { OpeningHoursTab } from "@/lib/utils/util.opening-hours";

interface OpeningHoursTabsProps {
  defaultTabId: string;
  tabs: OpeningHoursTab[];
}

/**
 * Tabbed seasonal opening hours for `/about` and `/contact`, opening by
 * default on the currently active season (or standard schedule outside seasons).
 */
export const OpeningHoursTabs = ({ defaultTabId, tabs }: OpeningHoursTabsProps) => {
  const t = useTranslations("storefront.about");

  return (
    <Tabs defaultValue={defaultTabId} className="gap-3">
      <TabsList className="w-full justify-start overflow-x-auto">
        {tabs.map((tab) => (
          <TabsTab key={tab.id} value={tab.id} className="shrink-0 gap-1.5">
            <span>{tab.name ?? t("standardHours")}</span>
            {tab.isCurrent ? (
              <Badge variant="secondary" className="px-1.5 py-0 text-[10px]">
                {t("currentSeason")}
              </Badge>
            ) : null}
          </TabsTab>
        ))}
      </TabsList>

      {tabs.map((tab) => (
        <TabsPanel key={tab.id} value={tab.id} className="flex flex-col gap-2">
          {tab.dateRangeLabel ? (
            <p className="text-xs text-muted-foreground">{tab.dateRangeLabel}</p>
          ) : null}
          <dl className="divide-y divide-border rounded-2xl bg-muted px-4 sm:px-6">
            {tab.rows.map((row) => (
              <div key={row.days} className="flex items-start justify-between gap-4 py-3 text-sm">
                <dt className="font-medium capitalize">{row.days}</dt>
                <dd
                  className={cn(
                    "flex flex-col items-end tabular-nums",
                    row.isOpen ? "text-foreground" : "text-muted-foreground",
                  )}
                >
                  {row.isOpen
                    ? row.ranges.map((range) => <span key={range}>{range}</span>)
                    : t("closed")}
                </dd>
              </div>
            ))}
          </dl>
        </TabsPanel>
      ))}
    </Tabs>
  );
};

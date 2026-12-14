"use client";

import { useTranslations } from "next-intl";

import { Badge, Tabs, TabsList, TabsPanel, TabsTab } from "@louez/ui";
import {
  DescriptionDetails,
  DescriptionItem,
  DescriptionList,
  DescriptionTerm,
} from "@louez/ui/components/description-list";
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
    <Tabs defaultValue={defaultTabId} className="gap-l">
      <TabsList className="w-full justify-start overflow-x-auto">
        {tabs.map((tab) => (
          <TabsTab key={tab.id} value={tab.id} className="shrink-0">
            <span>{tab.name ?? t("standardHours")}</span>
            {tab.isCurrent ? (
              <Badge variant="secondary" size="xs">
                {t("currentSeason")}
              </Badge>
            ) : null}
          </TabsTab>
        ))}
      </TabsList>

      {tabs.map((tab) => (
        <TabsPanel key={tab.id} value={tab.id} className="flex flex-col gap-m">
          {tab.dateRangeLabel ? (
            <p className="text-body-s text-muted-foreground">{tab.dateRangeLabel}</p>
          ) : null}
          {/* The same table as the standard hours (OpeningHoursCard). */}
          <DescriptionList className="gap-zero divide-y divide-border corner-xl bg-muted px-xl sm:px-xxl">
            {tab.rows.map((row) => (
              <DescriptionItem key={row.days} className="items-start py-l">
                <DescriptionTerm className="font-medium capitalize text-foreground">
                  {row.days}
                </DescriptionTerm>
                <DescriptionDetails
                  className={cn(
                    "flex flex-col items-end tabular-nums",
                    !row.isOpen && "text-foreground/60",
                  )}
                >
                  {row.isOpen
                    ? row.ranges.map((range) => <span key={range}>{range}</span>)
                    : t("closed")}
                </DescriptionDetails>
              </DescriptionItem>
            ))}
          </DescriptionList>
        </TabsPanel>
      ))}
    </Tabs>
  );
};

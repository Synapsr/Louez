"use client";

import { useTranslations } from "next-intl";

import { Tabs, TabsList, TabsTab } from "@louez/ui";

import { WHATS_NEW_CATEGORIES } from "@/lib/whats-new.constants";

import { isWhatsNewFilter, WHATS_NEW_FILTERS, type WhatsNewFilter } from "./util.whats-new-page";

interface WhatsNewFiltersProps {
  counts: Record<WhatsNewFilter, number>;
  onValueChange: (value: WhatsNewFilter) => void;
  value: WhatsNewFilter;
}

/**
 * A segmented control: the filter narrows the feed. The counts read as quiet
 * figures beside their label rather than coloured chips — four chips in a row
 * were the loudest thing above the feed.
 */
export const WhatsNewFilters = ({ counts, onValueChange, value }: WhatsNewFiltersProps) => {
  const t = useTranslations("dashboard.whatsNew");

  return (
    // The row bleeds 4px each side (room for the focus ring), so its cap is
    // the parent's width plus that bleed: capped at `max-w-full` it came out
    // 8px short and scrolled by 4px on every screen.
    <div className="-mx-xs max-w-[calc(100%+0.5rem)] min-w-0 overflow-x-auto px-xs [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <Tabs
        onValueChange={(next) => {
          if (isWhatsNewFilter(next)) onValueChange(next);
        }}
        value={value}
      >
        <TabsList className="bg-muted max-sm:w-max max-sm:min-w-full max-sm:justify-start">
          {WHATS_NEW_FILTERS.map((filter) => (
            <TabsTab
              className="px-m text-body-m sm:h-8 sm:px-l sm:text-body-m"
              key={filter}
              value={filter}
            >
              {filter === "all" ? t("filters.all") : t(WHATS_NEW_CATEGORIES[filter].labelKey)}
              <span className="text-muted-foreground dark:in-data-active:text-foreground/80 text-body-s font-medium tabular-nums">
                {counts[filter]}
              </span>
            </TabsTab>
          ))}
        </TabsList>
      </Tabs>
    </div>
  );
};

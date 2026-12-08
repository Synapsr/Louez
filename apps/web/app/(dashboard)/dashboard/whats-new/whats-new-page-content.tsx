"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { CheckCheck } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { usePostHog } from "posthog-js/react";

import { Button } from "@louez/ui";
import { WhatsNewGlassIcon } from "@louez/ui/icons/glass";

import { DashboardPageEmptyState } from "@/components/dashboard/shared/dashboard-page-empty-state";
import { useWhatsNew } from "@/hooks/use-whats-new";
import {
  productAnalyticsEvents,
  whatsNewAnalyticsBaseProperties,
} from "@/lib/product-analytics/analytics-events";

import {
  countWhatsNewByFilter,
  groupWhatsNewByMonth,
  type WhatsNewFilter,
} from "./util.whats-new-page";
import { WhatsNewEntryCard } from "./whats-new-entry-card";
import { WhatsNewLead } from "./whats-new-lead";
import { WhatsNewFilters } from "./whats-new-filters";

export const WhatsNewPageContent = () => {
  const t = useTranslations("dashboard.whatsNew");
  const format = useFormatter();
  const posthog = usePostHog();
  const { announcements, markAllSeen, unseenCount, unseenIds } = useWhatsNew();
  const hasTrackedView = useRef(false);
  const [filter, setFilter] = useState<WhatsNewFilter>("all");
  const unread = useMemo(() => new Set(unseenIds), [unseenIds]);

  const counts = useMemo(() => countWhatsNewByFilter(announcements), [announcements]);

  const filtered = useMemo(
    () =>
      filter === "all"
        ? announcements
        : announcements.filter((announcement) => announcement.category === filter),
    [announcements, filter],
  );

  // The lead is the newest entry of the filter that has a demo — the window
  // is made for one — or simply the newest when none has. The feed below
  // leaves it out, so no entry shows twice.
  const lead = useMemo(
    () => filtered.find((announcement) => announcement.media) ?? filtered[0],
    [filtered],
  );

  const groups = useMemo(
    () => groupWhatsNewByMonth(filtered.filter((announcement) => announcement !== lead)),
    [filtered, lead],
  );

  /** Where each month starts in the feed, so the sides alternate across months. */
  const feedOffsets = useMemo(() => {
    let count = 0;
    return groups.map((group) => {
      const start = count;
      count += group.announcements.length;
      return start;
    });
  }, [groups]);

  useEffect(() => {
    if (hasTrackedView.current) return;
    hasTrackedView.current = true;

    posthog.capture(productAnalyticsEvents.whatsNewListViewed, {
      ...whatsNewAnalyticsBaseProperties,
      announcement_count: announcements.length,
      unseen_count: unseenCount,
    });
  }, [announcements.length, posthog, unseenCount]);

  return (
    <div className="space-y-6 sm:space-y-8">
      <header className="min-w-0 space-y-1.5">
        <h1 className="text-foreground text-2xl leading-tight font-bold tracking-[-0.02em] sm:text-[1.75rem]">
          {t("title")}
        </h1>
        <p className="text-muted-foreground max-w-xl text-sm leading-relaxed text-pretty sm:text-[15px]">
          {t("pageDescription")}
        </p>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="min-w-0 max-sm:w-full">
          <WhatsNewFilters counts={counts} onValueChange={setFilter} value={filter} />
        </div>
        {unread.size > 0 && (
          <Button className="max-sm:-ml-3" onClick={markAllSeen} size="sm" variant="ghost">
            <CheckCheck className="size-4" />
            {t("markAllAsRead")}
          </Button>
        )}
      </div>

      {!lead ? (
        // The app's empty page, straight on the page (no frame): the
        // Nouveautés glass icon drawn large, the words, and the way back to
        // every entry when a filter emptied it.
        <DashboardPageEmptyState
          actions={
            filter !== "all" ? (
              <Button onClick={() => setFilter("all")} size="lg" variant="outline">
                {t("viewAll")}
              </Button>
            ) : undefined
          }
          description={t(filter === "all" ? "empty" : "filterEmpty")}
          illustration={{ main: WhatsNewGlassIcon }}
          title={t("emptyTitle")}
        />
      ) : (
        <div className="space-y-8 sm:space-y-10">
          <WhatsNewLead announcement={lead} isUnread={unread.has(lead.id)} />
          {groups.map((group, groupIndex) => (
            <section key={group.key}>
              <h2 className="text-muted-foreground px-1 text-[13px] font-semibold first-letter:uppercase">
                {format.dateTime(group.date, { month: "long", year: "numeric" })}
              </h2>
              {/* The month's entries as compact leads, one per line, the demo
                  on alternate sides. */}
              <div className="mt-3 space-y-2.5">
                {group.announcements.map((announcement, index) => (
                  <WhatsNewEntryCard
                    announcement={announcement}
                    isUnread={unread.has(announcement.id)}
                    key={announcement.id}
                    // Staggered across the whole feed, months included.
                    mediaSide={(feedOffsets[groupIndex] + index) % 2 === 0 ? "end" : "start"}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
};

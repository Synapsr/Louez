"use client";

import { useEffect, useMemo, useRef } from "react";

import { useInfiniteQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
// eslint-disable-next-line no-restricted-imports
import { formatDistance } from "date-fns";
import { resolveFormatLocale } from "@/lib/i18n/format-locale";
import { Activity } from "lucide-react";

import type { ProductUnitActivityPage } from "@louez/api/services";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, ScrollArea } from "@louez/ui";
import { RepeatSolidIcon, SpinnerSolidIcon } from "@louez/ui/icons";
import { cn } from "@louez/utils";

import { EmptyState } from "@/components/ui/empty-state";
import { orpc } from "@/lib/orpc/react";

import { useStoreTimezone } from "@/contexts/store-context";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { formatStoreDate } from "@/lib/utils/store-date";

import {
  UNIT_EVENT_CONFIG,
  type UnitActivityBadgeVariant,
  type UnitEventType,
} from "./product-unit-activity.constants";

/** The reservation history's tints, one per kind of event. */
const UNIT_EVENT_TONES: Record<UnitActivityBadgeVariant, { bg: string; icon: string }> = {
  success: {
    bg: "bg-emerald-100 dark:bg-emerald-950/50",
    icon: "text-emerald-600 dark:text-emerald-400",
  },
  failed: { bg: "bg-red-100 dark:bg-red-950/50", icon: "text-red-600 dark:text-red-400" },
  pending: { bg: "bg-amber-100 dark:bg-amber-950/50", icon: "text-amber-600 dark:text-amber-400" },
  progress: { bg: "bg-blue-100 dark:bg-blue-950/50", icon: "text-blue-600 dark:text-blue-400" },
  review: { bg: "bg-blue-100 dark:bg-blue-950/50", icon: "text-blue-600 dark:text-blue-400" },
  submitted: { bg: "bg-gray-100 dark:bg-gray-900/50", icon: "text-gray-600 dark:text-gray-400" },
  expired: { bg: "bg-gray-100 dark:bg-gray-900/50", icon: "text-gray-600 dark:text-gray-400" },
};

/** A unit added reads as the reservation's own creation: the primary tint. */
const CREATED_TONE = { bg: "bg-primary/10", icon: "text-primary" };
import { groupReservationActivity } from "./util.product-activity";

interface ProductActivityFeedProps {
  initialPage: ProductUnitActivityPage;
  locale: string;
  productId: string;
  referenceDate: string;
  readOnly?: boolean;
  /**
   * The feed is the page's content (the Historique tab): it grows with the
   * page and loads more as the page scrolls, instead of scrolling inside a
   * fixed-height box.
   */
  unbounded?: boolean;
}

export const ProductActivityFeed = ({
  initialPage,
  locale,
  productId,
  referenceDate,
  readOnly = false,
  unbounded = false,
}: ProductActivityFeedProps) => {
  const t = useTranslations();
  const scrollAreaRef = useRef<HTMLDivElement>(null);
  const loadMoreRef = useRef<HTMLDivElement>(null);
  const dateFnsLocale = resolveFormatLocale(locale).dateFns;
  const { intl: formatLocale } = useFormatLocale();
  const timezone = useStoreTimezone();
  const referenceNow = new Date(referenceDate);

  const query = useInfiniteQuery(
    orpc.dashboard.products.getActivity.infiniteOptions({
      input: (cursor: string | undefined) => ({ id: productId, cursor }),
      initialData: {
        pages: [initialPage],
        pageParams: [undefined],
      },
      initialPageParam: undefined,
      getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
      staleTime: 30_000,
      enabled: !readOnly,
    }),
  );

  const activity = useMemo(
    () => readOnly ? initialPage.items : query.data.pages.flatMap((page) => page.items),
    [readOnly, initialPage.items, query.data.pages],
  );
  const groupedActivity = useMemo(() => groupReservationActivity(activity), [activity]);
  const shouldConstrainHeight =
    !unbounded && (query.hasNextPage || groupedActivity.length > 7);

  useEffect(() => {
    const target = loadMoreRef.current;
    const viewport = unbounded
      ? null
      : (scrollAreaRef.current?.querySelector<HTMLElement>(
          '[data-slot="scroll-area-viewport"]',
        ) ?? null);

    if (
      readOnly ||
      !target ||
      (!unbounded && !viewport) ||
      !query.hasNextPage ||
      query.isFetchingNextPage ||
      query.isFetchNextPageError
    ) {
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          void query.fetchNextPage();
        }
      },
      {
        root: viewport,
        rootMargin: "0px 0px 96px",
      },
    );

    observer.observe(target);
    return () => observer.disconnect();
  }, [
    readOnly,
    unbounded,
    query.fetchNextPage,
    query.hasNextPage,
    query.isFetchNextPageError,
    query.isFetchingNextPage,
  ]);

  const timeline = (
    <>
              {/* The reservation page's history: a line through tinted icon
                  circles, each event titled, its units as badges, its exact
                  date and time on the right (how long ago on hover). */}
              <div className="relative">
              <div
                aria-hidden
                className="bg-border absolute top-1 bottom-1 left-5 w-px -translate-x-1/2"
              />
              <ul className="relative space-y-4 py-1 pr-1">
                {groupedActivity.map(({ event, identifiers }) => {
                  const eventType = event.type as UnitEventType;
                  const config = UNIT_EVENT_CONFIG[eventType] ?? UNIT_EVENT_CONFIG.updated;
                  const tone = UNIT_EVENT_TONES[config.variant];
                  const Icon = config.icon;
                  const createdAt = new Date(event.createdAt);

                  return (
                    <li key={event.id} className="relative flex gap-3 pl-1">
                      <span
                        aria-hidden
                        className={cn(
                          "relative z-10 flex size-8 shrink-0 items-center justify-center rounded-full",
                          eventType === "created" ? CREATED_TONE.bg : tone.bg,
                        )}
                      >
                        <Icon
                          className={cn(
                            "size-4",
                            eventType === "created" ? CREATED_TONE.icon : tone.icon,
                          )}
                        />
                      </span>
                      <div className="flex min-w-0 flex-1 flex-col gap-1 pt-1.5 sm:flex-row sm:items-start sm:justify-between sm:gap-3">
                        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                          <p className="text-sm font-medium">
                            {t(`dashboard.products.detail.activity.types.${eventType}`)}
                          </p>
                          {identifiers.map((identifier) => (
                            <Badge
                              key={identifier}
                              variant="tertiary"
                              className="h-4 border-0 px-1.5 py-0 font-mono text-[10px]"
                            >
                              {identifier}
                            </Badge>
                          ))}
                        </div>
                        <time
                          dateTime={event.createdAt}
                          title={formatDistance(createdAt, referenceNow, {
                            addSuffix: true,
                            locale: dateFnsLocale,
                          })}
                          className="text-muted-foreground shrink-0 text-xs tabular-nums"
                        >
                          {formatStoreDate(createdAt, timezone, "COMPACT_DATETIME", formatLocale)}
                        </time>
                      </div>
                    </li>
                  );
                })}

                {!readOnly && query.hasNextPage && (
                  <li aria-live="polite" className="flex min-h-9 items-center justify-center">
                    <div ref={loadMoreRef}>
                      {query.isFetchNextPageError ? (
                        <Button
                          onClick={() => void query.fetchNextPage()}
                          size="sm"
                          variant="ghost"
                        >
                          <RepeatSolidIcon />
                          {t("common.refresh")}
                        </Button>
                      ) : query.isFetchingNextPage ? (
                        <span
                          aria-label={t("common.loading")}
                          className="text-muted-foreground inline-flex"
                          role="status"
                        >
                          <SpinnerSolidIcon aria-hidden="true" className="size-4 animate-spin" />
                        </span>
                      ) : null}
                    </div>
                  </li>
                )}
              </ul>
              </div>
    </>
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Activity className="size-4" />
          {t("dashboard.products.detail.activity.title")}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {activity.length === 0 ? (
          <EmptyState icon={Activity} title={t("dashboard.products.detail.activity.empty")} />
        ) : (
          <div ref={scrollAreaRef}>
            {/* Bounded (a card among others): its own scroll, from 7 events.
                Unbounded (the Stock tab): no scroll area at all — it grows with
                the page, and the page's own scroll carries it. */}
            {unbounded ? (
              timeline
            ) : (
            <ScrollArea
              className={cn("w-full", shouldConstrainHeight ? "h-96" : "h-auto")}
              scrollFade
              scrollbarGutter
            >
              {timeline}
            </ScrollArea>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
};

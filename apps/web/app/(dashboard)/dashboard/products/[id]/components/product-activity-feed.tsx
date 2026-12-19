"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { useInfiniteQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
// eslint-disable-next-line no-restricted-imports
import { formatDistance } from "date-fns";
import { resolveFormatLocale } from "@/lib/i18n/format-locale";
import { Activity, ChevronDown } from "lucide-react";

import type { ProductUnitActivityPage } from "@louez/api/services";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ScrollArea,
  Spinner,
} from "@louez/ui";
import { IconTile, type IconTileProps } from "@louez/ui/components/icon-tile";
import { RepeatSolidIcon } from "@louez/ui/icons";
import { cn } from "@louez/utils";

import { HomeEmptyState } from "@/components/dashboard/home/home-empty-state";
import { LIST_TABLE_FRAME } from "@/components/dashboard/shared/list-toolbar";
import { orpc } from "@/lib/orpc/react";

import { useStoreTimezone } from "@/contexts/store-context";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { formatStoreDate } from "@/lib/utils/store-date";

import {
  UNIT_EVENT_CONFIG,
  type UnitActivityBadgeVariant,
  type UnitEventType,
} from "./product-unit-activity.constants";
import { groupReservationActivity } from "./util.product-activity";

/** The reservation history's tints, one per kind of event. */
const UNIT_EVENT_TONES: Record<UnitActivityBadgeVariant, IconTileTone> = {
  success: "success",
  failed: "error",
  pending: "warning",
  progress: "muted",
  review: "muted",
  submitted: "muted",
  expired: "muted",
};

/** A unit added reads as the reservation's own creation: the neutral tile in ink. */
const CREATED_TONE: IconTileTone = "neutral";

/** In the Stock tab, the events shown at first, and how many more each « Voir plus » adds. */
const ACTIVITY_STEP = 10;

type IconTileTone = NonNullable<IconTileProps["tone"]>;

interface ProductActivityFeedProps {
  initialPage: ProductUnitActivityPage;
  locale: string;
  productId: string;
  referenceDate: string;
  readOnly?: boolean;
  /**
   * In the Stock tab, under the inventory: no card — a heading as the
   * inventory's, the events in one frame as its table, ten at first and ten
   * more with each « Voir plus » (loading the next page when it runs out),
   * instead of scrolling inside a fixed-height box.
   */
  embedded?: boolean;
}

export const ProductActivityFeed = ({
  initialPage,
  locale,
  productId,
  referenceDate,
  readOnly = false,
  embedded = false,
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
    () => (readOnly ? initialPage.items : query.data.pages.flatMap((page) => page.items)),
    [readOnly, initialPage.items, query.data.pages],
  );
  const groupedActivity = useMemo(() => groupReservationActivity(activity), [activity]);
  const shouldConstrainHeight = query.hasNextPage || groupedActivity.length > 7;

  const [visibleCount, setVisibleCount] = useState(ACTIVITY_STEP);
  const visibleActivity = embedded ? groupedActivity.slice(0, visibleCount) : groupedActivity;
  const canShowMore =
    embedded &&
    (groupedActivity.length > visibleCount || (!readOnly && Boolean(query.hasNextPage)));
  const showMore = () => {
    const next = visibleCount + ACTIVITY_STEP;
    setVisibleCount(next);
    if (!readOnly && groupedActivity.length < next && query.hasNextPage) {
      void query.fetchNextPage();
    }
  };

  // The card (a feed among others) loads the next page as its own scroll
  // nears the end. The Stock tab's feed loads it with « Voir plus ».
  useEffect(() => {
    const target = loadMoreRef.current;
    const viewport =
      scrollAreaRef.current?.querySelector<HTMLElement>('[data-slot="scroll-area-viewport"]') ??
      null;

    if (
      embedded ||
      readOnly ||
      !target ||
      !viewport ||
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
    embedded,
    query.fetchNextPage,
    query.hasNextPage,
    query.isFetchNextPageError,
    query.isFetchingNextPage,
  ]);

  // The reservation page's history: tinted icon circles, each event titled,
  // its units as badges, its exact date and time on the right (how long ago
  // on hover). The thread runs from one circle to the next, between them
  // only: it never passes under a circle, whose tint would show it through.
  const timeline = (
    <ul>
      {visibleActivity.map(({ event, identifiers }, index) => {
        const eventType = event.type as UnitEventType;
        const config = UNIT_EVENT_CONFIG[eventType] ?? UNIT_EVENT_CONFIG.updated;
        const tone = UNIT_EVENT_TONES[config.variant];
        const Icon = config.icon;
        const createdAt = new Date(event.createdAt);
        const isLast = index === visibleActivity.length - 1;

        return (
          <li key={event.id} className="flex gap-l">
            <div className="flex shrink-0 flex-col items-center">
              <IconTile
                size="sm"
                shape="round"
                tone={eventType === "created" ? CREATED_TONE : tone}
              >
                <Icon />
              </IconTile>
              {isLast ? null : <span aria-hidden className="bg-border my-xs w-0.5 flex-1" />}
            </div>
            <div
              className={cn(
                "flex min-w-0 flex-1 flex-col gap-xs",
                "pt-s",
                !isLast && "pb-xl",
                "sm:flex-row sm:items-start sm:justify-between sm:gap-l",
              )}
            >
              <div className="flex min-w-0 flex-wrap items-center gap-s">
                <p className="text-body-m font-medium">
                  {t(`dashboard.products.detail.activity.types.${eventType}`)}
                </p>
                {identifiers.map((identifier) => (
                  <Badge
                    key={identifier}
                    variant="tertiary"
                    className="h-4 edge-none px-s py-zero font-data text-body-xs"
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
                className="text-muted-foreground shrink-0 text-body-s tabular-nums"
              >
                {formatStoreDate(createdAt, timezone, "COMPACT_DATETIME", formatLocale)}
              </time>
            </div>
          </li>
        );
      })}

      {!embedded && !readOnly && query.hasNextPage && (
        <li aria-live="polite" className="flex min-h-9 items-center justify-center">
          <div ref={loadMoreRef}>
            {query.isFetchNextPageError ? (
              <Button onClick={() => void query.fetchNextPage()} size="sm" variant="ghost">
                <RepeatSolidIcon />
                {t("common.refresh")}
              </Button>
            ) : query.isFetchingNextPage ? (
              <span
                aria-label={t("common.loading")}
                className="text-muted-foreground inline-flex"
                role="status"
              >
                <Spinner aria-hidden="true" className="size-4" />
              </span>
            ) : null}
          </div>
        </li>
      )}
    </ul>
  );

  const empty = (
    <HomeEmptyState
      compact
      illustration="activity"
      title={t("dashboard.products.detail.activity.empty")}
      description={t("dashboard.products.detail.activity.emptyDescription")}
    />
  );

  if (embedded) {
    return (
      <section className="space-y-l" aria-labelledby="product-unit-activity-title">
        <h2 id="product-unit-activity-title" className="text-body-l font-heavy">
          {t("dashboard.products.detail.activity.title")}
        </h2>
        {activity.length === 0 ? (
          empty
        ) : (
          // One frame, as the inventory's table, the same inset on every side.
          <div className={cn(LIST_TABLE_FRAME, "p-xl")}>
            {timeline}
            {canShowMore ? (
              <Button
                type="button"
                variant="ghost"
                className="mt-l w-full"
                isPending={query.isFetchingNextPage}
                onClick={showMore}
              >
                <ChevronDown data-slot="icon" className="size-4" />
                {query.isFetchNextPageError
                  ? t("common.refresh")
                  : t("dashboard.products.detail.activity.showMore")}
              </Button>
            ) : null}
          </div>
        )}
      </section>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-m text-body-l">
          <Activity className="size-4" />
          {t("dashboard.products.detail.activity.title")}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {activity.length === 0 ? (
          empty
        ) : (
          // A card among others: its own scroll, from 7 events.
          <div ref={scrollAreaRef}>
            <ScrollArea
              className={cn("w-full", shouldConstrainHeight ? "h-96" : "h-auto")}
              scrollFade
              scrollbarGutter
            >
              {timeline}
            </ScrollArea>
          </div>
        )}
      </CardContent>
    </Card>
  );
};

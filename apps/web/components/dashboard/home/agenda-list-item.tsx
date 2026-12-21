"use client";

import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  MapPin,
  PackageCheck,
  PackageOpen,
  Store,
} from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { type RefObject, useEffect, useRef, useState } from "react";

import { Badge, Tooltip, TooltipPopup, TooltipTrigger } from "@louez/ui";
import { cn } from "@louez/utils";

import { DashboardListRow } from "@/components/dashboard/shared/dashboard-list-row";
import { useStore } from "@/contexts/store-context";
import type { AgendaEntry } from "@/lib/dashboard/util.day-agenda";
import { clockTimeOptions, splitDayPeriod } from "@/lib/i18n/clock-time";
import { getLateness } from "@/lib/dashboard/util.lateness";
import { getReservationDetailHref } from "@/lib/product-analytics/reservation-analytics";

import type { HomeReservation } from "./home-types";
import { ProductSummary } from "./product-summary";
import { ProductThumbs } from "./product-thumbs";
import { useLatenessText } from "./use-lateness-text";
import { type AgendaPlace, getAgendaPlace } from "./util.agenda-place";

/** Where the row sits on the day's thread: it starts, runs through, or ends there. */
export type AgendaThread = "only" | "first" | "middle" | "last";

interface AgendaListItemProps {
  entry: AgendaEntry<HomeReservation>;
  timeZone: string;
  thread: AgendaThread;
  /** Above "now" and recorded: done, so it steps back. */
  isDone?: boolean;
  /** For how late a hand-over or return not yet recorded is. */
  now: Date;
  /** The store has several places: each row says where it happens. */
  showPlaces?: boolean;
  /** The store marks reservations prepared: a departure says whether it is. */
  showPreparation?: boolean;
  className?: string;
}

/**
 * One line of the day's agenda: the time, a dot on the day's thread for
 * which way the gear goes, who in bold, then what — the first product and
 * how many more — with their photos and the reservation number at the end.
 * A store with several places adds where: beside the products on a wide
 * row, on a line of its own below them on a narrow one.
 * A hand-over or return whose time has passed without being recorded says
 * how late under its time; one that is done steps back.
 */
export const AgendaListItem = ({
  entry,
  timeZone,
  thread,
  isDone = false,
  now,
  showPlaces = false,
  showPreparation = false,
  className,
}: AgendaListItemProps) => {
  const t = useTranslations("dashboard.home");
  const format = useFormatter();
  const locale = useLocale();
  const latenessText = useLatenessText();
  const { reservation, kind } = entry;
  const clock = splitDayPeriod(
    format.dateTime(entry.at, { ...clockTimeOptions(locale), timeZone }),
  );
  const titleRef = useRef<HTMLSpanElement>(null);
  const isDeparture = kind === "departure";
  const Arrow = isDeparture ? ArrowUpRight : ArrowDownRight;
  const { storeName } = useStore();
  const place = showPlaces ? getAgendaPlace(entry, storeName) : null;
  const preparationLabel = reservation.preparedAt
    ? t("activity.prepared")
    : t("activity.notPrepared");
  const isPreparationFolded = usePreparationFolded(titleRef, showPreparation && isDeparture);

  const what = (
    <>
      <span
        className={cn(
          "shrink-0 font-heavy",
          isDeparture ? "text-reservation-confirmed-text" : "text-primary-ink",
        )}
      >
        {t(isDeparture ? "today.agenda.departure" : "today.agenda.return")}
      </span>
      <span aria-hidden className="text-muted-foreground/60">
        ·
      </span>
      <ProductSummary items={reservation.items} />
    </>
  );

  return (
    <DashboardListRow
      href={getReservationDetailHref(
        reservation.id,
        isDeparture ? "home_departure" : "home_return",
      )}
      // On the home card's 12px padding, like the requests' rows.
      className={cn(
        "sm:px-m",
        isDone && "opacity-55 transition-opacity hover:opacity-100 focus-visible:opacity-100",
        className,
      )}
      leading={
        <>
          <span className="flex w-11 shrink-0 flex-col font-data text-body-m font-heavy tabular-nums">
            {clock.time}
            {/* On a 12-hour clock, the period under the figures ("AM"). */}
            {clock.period ? (
              <span className="text-body-xs font-medium text-muted-foreground">{clock.period}</span>
            ) : null}
            {/* Past its time and not recorded: how late, the way the
                overdue block says it. */}
            {reservation.isOverdue && (
              <span className="text-reservation-rejected-text text-body-s font-heavy">
                +{latenessText(getLateness(entry.at, now, timeZone))}
              </span>
            )}
          </span>
          <span aria-hidden className="relative w-7 shrink-0 self-stretch">
            {/* The day's thread, from the first row to the last: it reaches
                across the row's padding and half the gap to the next row (whose
                own thread takes the other half, so the translucent line never
                doubles at the joint), and stops short of each node, so it never
                shows through the tint. Two even halves keep the node at the
                row's middle. */}
            <span className="absolute inset-x-0 -top-[calc(var(--space-l)+var(--space-xxs)/2)] -bottom-[calc(var(--space-l)+var(--space-xxs)/2)] flex flex-col items-center gap-xs">
              <span
                className={cn(
                  "w-0.5 flex-1",
                  (thread === "middle" || thread === "last") && "bg-border",
                )}
              />
              <span
                className={cn(
                  "flex size-6.5 shrink-0 items-center justify-center corner-full",
                  isDeparture ? "bg-success/12 text-success" : "bg-accent text-primary-ink",
                )}
              >
                <Arrow className="size-3.5" strokeWidth={2.5} />
              </span>
              <span
                className={cn(
                  "w-0.5 flex-1",
                  (thread === "first" || thread === "middle") && "bg-border",
                )}
              />
            </span>
          </span>
        </>
      }
      title={
        // The name keeps the line: where it is short, the preparation mark
        // folds to its icon, its words in a tooltip and for screen readers.
        <span
          ref={titleRef}
          className="@container/agenda-title flex min-w-0 flex-1 items-center gap-m"
        >
          <span className="truncate font-heavy">
            {reservation.customer.firstName} {reservation.customer.lastName}
          </span>
          {/* A fact, like the reservation's own page says it. */}
          {showPreparation && isDeparture && (
            <Tooltip disabled={!isPreparationFolded}>
              <TooltipTrigger render={<span />} className="flex shrink-0">
                <Badge variant="secondary" size="sm">
                  {reservation.preparedAt ? (
                    <PackageCheck aria-hidden />
                  ) : (
                    <PackageOpen aria-hidden />
                  )}
                  <span className="sr-only @min-[20rem]/agenda-title:not-sr-only">
                    {preparationLabel}
                  </span>
                </Badge>
              </TooltipTrigger>
              <TooltipPopup>{preparationLabel}</TooltipPopup>
            </Tooltip>
          )}
        </span>
      }
      subtitle={
        place ? (
          // The row's own width decides: from 24rem the place sits after the
          // products, which give way first; below, it takes a line of its own,
          // and on a phone's width the first product's name gives way whole
          // to "+ N more" (its photo stays) rather than as a stray letter; a
          // lone product keeps its name, cut.
          <span className="@container/agenda-line min-w-0 flex-1">
            <span className="flex min-w-0 flex-col gap-xxs @min-[24rem]/agenda-line:flex-row @min-[24rem]/agenda-line:items-center @min-[24rem]/agenda-line:gap-l">
              <span className="flex min-w-0 items-center gap-s @max-[10rem]/agenda-line:[&>.truncate:not(:last-child)]:hidden">
                {what}
              </span>
              <AgendaPlaceLabel place={place} isDeparture={isDeparture} />
            </span>
          </span>
        ) : (
          what
        )
      }
      meta={
        <span className="flex items-center gap-l">
          {/* On a phone, one photo leaves the words their room. */}
          <ProductThumbs
            items={reservation.items}
            className="max-sm:[&>:not(:first-child)]:hidden"
          />
          {/* Some numbers run long (imports, tests): cut, the full one on hover. */}
          <span
            title={`#${reservation.number}`}
            className={cn(
              "hidden max-w-28",
              "truncate font-data text-body-s font-regular",
              "text-muted-foreground",
              "sm:inline",
            )}
          >
            #{reservation.number}
          </span>
        </span>
      }
    />
  );
};

/** Below this width the preparation badge shows its icon alone (its `@min-[20rem]`). */
const PREPARATION_FOLD_REM = 20;

/**
 * Whether the title line is narrow enough that the preparation badge has
 * folded to its icon, so its words go in a tooltip only then.
 */
const usePreparationFolded = (ref: RefObject<HTMLElement | null>, enabled: boolean) => {
  const [folded, setFolded] = useState(false);

  useEffect(() => {
    const element = ref.current;
    if (!enabled || !element || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      setFolded(element.getBoundingClientRect().width < PREPARATION_FOLD_REM * rem);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, enabled]);

  return folded;
};

/**
 * The row's place in a few words: the store's place behind a shop, or the
 * customer's town behind a pin for a delivered leg. A return coming back to
 * another place than it left from reads "from → to", the arrival in ink and
 * kept whole the longest.
 */
const AgendaPlaceLabel = ({ place, isDeparture }: { place: AgendaPlace; isDeparture: boolean }) => {
  const t = useTranslations("dashboard.home.today.agenda");
  const Icon = place.kind === "store" ? Store : MapPin;
  // In full on hover, and for screen readers where the row shows less.
  const label =
    place.kind === "address"
      ? t(isDeparture ? "deliveredTo" : "collectedFrom", { city: place.city })
      : place.from
        ? t("placeMoved", { from: place.from, to: place.name })
        : place.name;

  return (
    <span
      title={label}
      className="flex min-w-0 shrink-0 items-center gap-xs @min-[24rem]/agenda-line:max-w-1/2"
    >
      <Icon aria-hidden className="size-3.5 shrink-0" />
      {place.kind === "store" && !place.from ? (
        <span className="min-w-0 truncate">{place.name}</span>
      ) : (
        <>
          <span aria-hidden className="flex min-w-0 items-center gap-xs">
            {place.kind === "address" ? (
              <span className="min-w-0 truncate">{place.city}</span>
            ) : (
              <>
                {/* Both ends keep a few letters; the departure gives way
                    first, down to those, before the arrival is cut. */}
                <span className="min-w-[5ch] grow basis-0 max-w-max truncate">{place.from}</span>
                <ArrowRight className="size-3 shrink-0" strokeWidth={2.5} />
                <span className="text-foreground min-w-[5ch] truncate font-medium">
                  {place.name}
                </span>
              </>
            )}
          </span>
          <span className="sr-only">{label}</span>
        </>
      )}
    </span>
  );
};

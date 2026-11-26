"use client";

import Link from "next/link";

import { ArrowDownRight, ArrowUpRight, ChevronRight, TriangleAlert } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";

import { cn } from "@louez/utils";

import { getOverdueListHref } from "@/lib/dashboard/util.home-links";
import type { OverdueSummary as OverdueSummaryData } from "@/lib/dashboard/util.overdue-summary";

import { HomeRowTile } from "./home-row-tile";
import type { OverdueHomeReservation } from "./home-types";
import { OverdueProductPile } from "./overdue-product-pile";

interface OverdueCompactProps {
  summary: OverdueSummaryData;
  /** The oldest overdue reservations, for the photos of the gear concerned. */
  rows: OverdueHomeReservation[];
  /** Server-side "now", so the relative times match the rendered markup. */
  now: Date;
}

/**
 * What previous days left to settle, in one row above the agenda, whatever
 * the day being read: how many and — only when both kinds are there — how
 * they split, with the agenda's arrows; since when is on hover. A row of the
 * card, not a block on it: no fill, a hairline under it. Red marks gear that
 * is not back, the one real risk; hand-overs left unticked are paperwork and
 * stay in ink. A small pile of photos of the gear concerned leads, in the
 * 40px tile of the card's rows. It opens them all in the reservations list,
 * which sorts them better than a home card can.
 */
export const OverdueCompact = ({ summary, rows, now }: OverdueCompactProps) => {
  const t = useTranslations("dashboard.home");
  const format = useFormatter();
  // Gear not back and hand-overs to confirm together: the total, then the split.
  const isMixed = summary.returns.count > 0 && summary.departures.count > 0;
  const isReturns = summary.returns.count > 0;
  // When it was due: "the oldest" only means something among several, and
  // agrees with what it follows (a return, a hand-over, a reservation).
  const dateKey =
    summary.total === 1
      ? isReturns
        ? "overdue.dueReturn"
        : "overdue.dueDeparture"
      : isMixed
        ? "overdue.oldestMixed"
        : isReturns
          ? "overdue.oldestReturn"
          : "overdue.oldestDeparture";

  const oldest = summary.oldestDueAt
    ? t(dateKey, { relative: format.relativeTime(summary.oldestDueAt, now) })
    : undefined;

  // Only gear out of the shop is red: alone, its count is the title.
  const titleIsRisk = !isMixed && isReturns;

  return (
    <div className="border-border shrink-0 border-b pb-2">
    <Link
      href={getOverdueListHref()}
      // Since when: on hover, and for assistive technologies, not in the row.
      title={oldest}
      className="group hover:bg-well focus-visible:ring-ring -mx-2 flex min-w-0 items-center gap-3 rounded-xl px-2 py-2 text-sm transition-colors focus-visible:ring-2 focus-visible:outline-none"
    >
      {/* The gear concerned, when known; the alert mark otherwise. */}
      {rows.some((row) => row.items.some((item) => item.product)) ? (
        <HomeRowTile tone="photo">
          <OverdueProductPile rows={rows} />
        </HomeRowTile>
      ) : (
        <HomeRowTile
          tone="muted"
          className={cn(
            isReturns &&
              "[--tile-tone:var(--destructive)] bg-destructive/10 text-badge-failed-foreground",
          )}
        >
          <TriangleAlert className="size-4.5" strokeWidth={2.25} />
        </HomeRowTile>
      )}

      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className={cn("font-bold", titleIsRisk && "text-badge-failed-foreground")}>
          {/* One kind only: it names itself, no split line to repeat it. */}
          {isMixed
            ? t("overdue.compact", { count: summary.total })
            : summary.returns.count > 0
              ? t("overdue.groupedNotReturned", { count: summary.returns.count })
              : t("overdue.groupedToConfirm", { count: summary.departures.count })}
        </span>
        {oldest && <span className="sr-only">{oldest}</span>}
        {isMixed && (
          <span className="text-muted-foreground flex min-w-0 flex-wrap items-center gap-x-1.5 text-xs font-medium">
            <span className="text-badge-failed-foreground inline-flex items-center gap-1 font-semibold">
              <ArrowDownRight className="size-3" strokeWidth={3} />
              {t("overdue.groupedNotReturned", { count: summary.returns.count })}
            </span>
            <span aria-hidden>·</span>
            <span className="inline-flex items-center gap-1">
              <ArrowUpRight className="text-success size-3" strokeWidth={3} />
              {t("overdue.groupedToConfirm", { count: summary.departures.count })}
            </span>
          </span>
        )}
      </span>

      {/* The whole strip opens the list: the chevron is enough to say so. */}
      <ChevronRight
        aria-label={t("viewAll")}
        className="text-muted-foreground/60 group-hover:text-muted-foreground size-4 shrink-0 transition-transform group-hover:translate-x-0.5"
      />
    </Link>
    </div>
  );
};

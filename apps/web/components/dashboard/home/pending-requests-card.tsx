"use client";

import Link from "next/link";

import { ArrowRight, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";

import { Badge, Button } from "@louez/ui";
import { ReservationsGlassIcon } from "@louez/ui/icons/glass";
import { cn } from "@louez/utils";

import { DashboardSectionCard } from "@/components/dashboard/shared/dashboard-section-card";
import { useStore } from "@/contexts/store-context";
import type { FirstDayPath as FirstDayPathData } from "@/lib/dashboard/util.first-day-path";
import type { PaymentsSetupState } from "@/lib/dashboard/util.payments-setup";
import { resolveStoreTimezone } from "@/lib/dashboard/util.store-day";

import { FirstDayPath } from "./first-day-path";
import { HomeEmptyState } from "./home-empty-state";
import { HomeListMore } from "./home-list-more";
import { HomeScrollZone } from "./home-scroll-zone";
import { PaymentsSetupStatus } from "./payments-setup-status";
import type { PendingHomeReservation } from "./home-types";
import { PendingListItem } from "./pending-list-item";

const PENDING_HREF = "/dashboard/reservations?status=pending&source=home_pending";
/** The requests oldest start first: those whose date has passed lead the list. */
const PAST_PENDING_HREF =
  "/dashboard/reservations?status=pending&sort=startDate&sortDirection=asc&source=home_pending";
/** Rows shown while the cards are stacked; side by side, the card scrolls. */
const STACKED_ROWS = 5;

interface PendingRequestsCardProps {
  /** Soonest start first, as many as the side-by-side card scrolls through. */
  pending: PendingHomeReservation[];
  pendingCount: number;
  /** Requests whose start has already passed: one line, never rows. */
  pastPendingCount: number;
  /** A new store's way to its first request; null once it has activity. */
  firstDay: FirstDayPathData | null;
  storeSlug: string;
  storeName: string;
  /**
   * Another action outranks this card's (the payment banner asks to activate
   * payments first): its button steps down to secondary.
   */
  hasPriorityAction: boolean;
  /** Online payment chosen, Stripe not charging yet. */
  paymentsSetup: PaymentsSetupState | null;
  /** A reeent store's banner already speaks for Stripe. */
  isFromReeent: boolean;
  /** Server-side "now", so the relative times match the rendered markup. */
  now: Date;
  className?: string;
}

/**
 * The requests waiting for an answer. Before any request can exist, the card
 * walks a new store through what unlocks them: a product, Stripe when it
 * chose online payment, then sharing the store. After that, an unfinished
 * Stripe reads as one line on top.
 */
export const PendingRequestsCard = ({
  pending,
  pendingCount,
  pastPendingCount,
  firstDay,
  storeSlug,
  storeName,
  hasPriorityAction,
  paymentsSetup,
  isFromReeent,
  now,
  className,
}: PendingRequestsCardProps) => {
  const t = useTranslations("dashboard.home");
  const timeZone = resolveStoreTimezone(useStore().timezone);

  const showsPaymentsStatus = paymentsSetup !== null && !firstDay && !isFromReeent;

  const body = (() => {
    if (firstDay && pending.length === 0) {
      return (
        <HomeScrollZone label={t("pending.title")}>
          <FirstDayPath
            path={firstDay}
            storeSlug={storeSlug}
            storeName={storeName}
            hasPriorityAction={hasPriorityAction}
            paymentsSetup={paymentsSetup}
            isFromReeent={isFromReeent}
          />
        </HomeScrollZone>
      );
    }
    if (pending.length === 0) {
      // The card's one message, centred in its room; what surrounds it stays quiet.
      return (
        <div className="flex flex-1 flex-col items-center justify-center">
          <HomeEmptyState
            size="compact"
            illustration={{ main: ReservationsGlassIcon }}
            title={t("requestsEmpty.upToDateTitle")}
            description={t("pending.empty")}
            story="upToDate"
          />
        </div>
      );
    }
    // The requests still to answer; the cut ones count those only.
    const liveCount = pendingCount - pastPendingCount;
    return (
      <HomeScrollZone label={t("pending.title")}>
        <div className="-mx-2 space-y-0.5 sm:-mx-3 @max-[55rem]/home:[&>*:nth-child(n+6)]:hidden">
          {pending.map((reservation) => (
            <PendingListItem
              key={reservation.id}
              reservation={reservation}
              timeZone={timeZone}
              now={now}
            />
          ))}
        </div>
        <HomeListMore
          href={PENDING_HREF}
          count={liveCount - STACKED_ROWS}
          className="@min-[55rem]/home:hidden"
        />
        <HomeListMore
          href={PENDING_HREF}
          count={liveCount - pending.length}
          className="@max-[55rem]/home:hidden"
        />
      </HomeScrollZone>
    );
  })();

  return (
    <DashboardSectionCard
      title={t("pending.title")}
      className={cn("@min-[55rem]/home:min-h-0", className)}
      contentClassName="flex min-h-0 flex-col gap-3"
      action={
        pendingCount > 0 ? (
          <>
            <Badge className="bg-primary text-primary-foreground rounded-full tabular-nums">
              {pendingCount}
            </Badge>
            <Button variant="ghost" size="sm" render={<Link href={PENDING_HREF} />}>
              <span className="max-sm:sr-only">{t("viewAll")}</span>
              <ArrowRight />
            </Button>
          </>
        ) : undefined
      }
    >
      {showsPaymentsStatus && paymentsSetup && (
        <div className="shrink-0">
          <PaymentsSetupStatus state={paymentsSetup} />
        </div>
      )}
      {body}
      {/* Requests whose date has passed can't be honoured as asked: summed
          up below the live ones, never in their way. */}
      {pastPendingCount > 0 && (
        <Link
          href={PAST_PENDING_HREF}
          className="group bg-well hover:bg-well-hover text-muted-foreground focus-visible:ring-ring flex shrink-0 items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors focus-visible:ring-2 focus-visible:outline-none"
        >
          <span className="min-w-0 flex-1">
            {t.rich("pending.past", {
              count: pastPendingCount,
              strong: (chunks) => <b className="text-foreground font-semibold">{chunks}</b>,
            })}
          </span>
          <span className="text-foreground inline-flex shrink-0 items-center gap-0.5 font-semibold">
            <span className="max-sm:sr-only">{t("viewAll")}</span>
            <ChevronRight className="size-4 transition-transform group-hover:translate-x-0.5" />
          </span>
        </Link>
      )}
    </DashboardSectionCard>
  );
};

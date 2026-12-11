"use client";

import Link from "next/link";

import { ArrowRight, ChevronRight, Clock, Plus } from "lucide-react";
import { useTranslations } from "next-intl";

import { Badge, Button } from "@louez/ui";
import { cn } from "@louez/utils";

import { SetupProgressRing } from "@/components/dashboard/setup/setup-progress-ring";
import { DashboardSectionCard } from "@/components/dashboard/shared/dashboard-section-card";
import { useStore } from "@/contexts/store-context";
import type { FirstDayPath as FirstDayPathData } from "@/lib/dashboard/util.first-day-path";
import type { PaymentsSetupState } from "@/lib/dashboard/util.payments-setup";
import { resolveStoreTimezone } from "@/lib/dashboard/util.store-day";

import { FirstDayPath } from "./first-day-path";
import { HomeEmptyState } from "./home-empty-state";
import { HomeListMore } from "./home-list-more";
import { HomeRowTile } from "./home-row-tile";
import { HomeScrollZone } from "./home-scroll-zone";
import { PaymentsSetupStatus } from "./payments-setup-status";
import type { PendingHomeReservation } from "./home-types";
import { PendingListItem } from "./pending-list-item";

const PENDING_HREF = "/dashboard/reservations?status=pending&source=home_pending";
/** The requests oldest start first: those whose date has passed lead the list. */
const PAST_PENDING_HREF =
  "/dashboard/reservations?status=pending&sort=startDate&sortDirection=asc&source=home_pending";
/**
 * Rows shown while the cards are stacked; side by side, the card scrolls.
 * Three, so that on a phone « Aujourd'hui » starts in the first screen.
 */
const STACKED_ROWS = 3;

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
  const tDashboard = useTranslations("dashboard");
  const timeZone = resolveStoreTimezone(useStore().timezone);

  const showsPaymentsStatus = paymentsSetup !== null && !firstDay && !isFromReeent;
  // The requests still to answer; those whose date has passed have their own line.
  const liveCount = pendingCount - pastPendingCount;
  const showsPath = firstDay !== null && pending.length === 0;

  const body = (() => {
    if (showsPath) {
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
        <HomeScrollZone label={t("pending.title")}>
          <div className="flex min-h-full flex-col items-center justify-center">
            <HomeEmptyState
              illustration="requests"
              title={t("requestsEmpty.upToDateTitle")}
              description={t("pending.empty")}
              action={
                <Button
                  variant="outline"
                  render={<Link href="/dashboard/reservations/new" />}
                >
                  <Plus />
                  {tDashboard("sidebar.newReservation")}
                </Button>
              }
            />
          </div>
        </HomeScrollZone>
      );
    }
    return (
      <HomeScrollZone label={t("pending.title")}>
        <div className="-mx-m space-y-xxs @max-[55rem]/home:[&>*:nth-child(n+4)]:hidden">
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
      density="compact"
      title={t("pending.title")}
      // The first-day path is the card's subject until the first request.
      description={showsPath && firstDay.current !== null ? t("path.title") : undefined}
      className={cn("@min-[55rem]/home:min-h-0", className)}
      contentClassName="flex min-h-0 flex-col gap-3"
      action={
        showsPath && firstDay.current !== null ? (
          // How far the path is, read like the sidebar's « Mise en route ».
          <span className="text-muted-foreground inline-flex items-center gap-s text-body-m font-heavy tabular-nums">
            <SetupProgressRing
              progress={(firstDay.completedCount / firstDay.steps.length) * 100}
              className="size-4"
            />
            {firstDay.completedCount}/{firstDay.steps.length}
          </span>
        ) : liveCount > 0 ? (
          // Counted: only what can still be answered; the passed ones have their line below.
          <>
            <Badge className="bg-primary text-primary-foreground corner-full tabular-nums">
              {liveCount}
            </Badge>
            <Button variant="ghost" size="sm" render={<Link href={PENDING_HREF} />}>
              <span className="max-sm:sr-only">{t("viewAll")}</span>
              <ArrowRight />
            </Button>
          </>
        ) : (
          // Nothing to count: the header keeps its height, level with « Aujourd'hui ».
          <span aria-hidden className="h-8" />
        )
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
        // A softer rule than the card's edge (a divider inside, not a border), and
        // the row's hover 4px under it, like its 4px from the card's sides.
        <div className="border-border/60 shrink-0 edge-t-s pt-xs">
        {/* The hover bleeds into the card's margin by the same 8px on the
            sides and at the bottom, so it sits 4px from the card's edge all
            round; its radius is the card's minus that inset (concentric). */}
        <Link
          href={PAST_PENDING_HREF}
          className="group hover:bg-muted text-muted-foreground focus-visible:ring-ring -mx-m -mb-m flex items-center gap-l corner-m px-m py-m text-body-m transition-colors focus-visible:ring-2 focus-visible:outline-none"
        >
          <HomeRowTile tone="muted">
            <Clock className="size-4.5" strokeWidth={1.9} />
          </HomeRowTile>
          <span className="min-w-0 flex-1">
            {t.rich("pending.past", {
              count: pastPendingCount,
              strong: (chunks) => <b className="text-foreground font-heavy">{chunks}</b>,
            })}
          </span>
          <span className="text-foreground inline-flex shrink-0 items-center gap-xxs font-heavy">
            <span className="max-sm:sr-only">{t("viewAll")}</span>
            <ChevronRight className="size-4 transition-transform group-hover:translate-x-0.5" />
          </span>
        </Link>
        </div>
      )}
    </DashboardSectionCard>
  );
};

import type { ReactNode } from "react";

import type { FirstDayPath } from "@/lib/dashboard/util.first-day-path";
import type { PaymentsSetupState } from "@/lib/dashboard/util.payments-setup";
import type { TimeOfDay } from "@/lib/dashboard/util.store-day";
import { cn } from "@louez/utils";

import { HomeHeader } from "./home-header";
import { HomeOffersRow } from "./home-offers-row";
import { HomeShopLine } from "./home-shop-line";
import type {
  HomeCalendarDay,
  HomeNextActivity,
  HomeReservation,
  OverdueHomeReservation,
  PendingHomeReservation,
  StoreMetrics,
  StoreState,
} from "./home-types";
import { MonthSummary } from "./month-summary";
import { PendingRequestsCard } from "./pending-requests-card";
import { TodayCard } from "./today-card";

export interface HomeViewProps {
  firstName: string;
  timeOfDay: TimeOfDay;
  storeState: StoreState;
  metrics: StoreMetrics;
  storeSlug: string;
  /** The store's favicon or logo, beside its address; a globe without one. */
  storeIconUrl: string | null;
  /** Requests are the owner's work here; otherwise "Aujourd'hui" takes the width. */
  showRequests: boolean;
  pending: PendingHomeReservation[];
  /** Requests whose start has already passed, summed up in one line. */
  pastPendingCount: number;
  departures: HomeReservation[];
  returns: HomeReservation[];
  /** A hand-over or a return was recorded today. */
  hasHandledToday: boolean;
  /** The oldest of what previous days left behind, per kind. */
  overdue: OverdueHomeReservation[];
  /** Today and the six days after it, always seven days. */
  week: HomeCalendarDay[];
  /** For a day with nothing planned: the next one that has something. */
  nextActivity: HomeNextActivity | null;
  /** A new store's way to its first request; null once it has activity. */
  firstDay: FirstDayPath | null;
  /** Online payment chosen at onboarding, Stripe not charging yet. */
  paymentsSetup: PaymentsSetupState | null;
  isFromReeent: boolean;
  /**
   * The home's next steps, two at most or a featured one alone (`HomeNextStep`, chosen by
   * `pickHomeNextSteps`): reeent's payments, the first product, the AI
   * assistant, the test reservation, a plan offer, "Se faire connaître" or
   * the reeent launch seats.
   */
  nextStep: ReactNode;
  /** Start of the store's today and "now", both server-side. */
  today: Date;
  now: Date;
  /** The store has several places: the agenda says where each row happens. */
  showPlaces: boolean;
  /** The store marks reservations prepared: today's departures say which are. */
  showPreparation: boolean;
}

/**
 * The home, from data to markup and nothing else: the dashboard page loads
 * the data and renders this.
 */
export const HomeView = ({
  firstName,
  timeOfDay,
  storeState,
  metrics,
  storeSlug,
  storeIconUrl,
  showRequests,
  pending,
  pastPendingCount,
  departures,
  returns,
  hasHandledToday,
  overdue,
  week,
  nextActivity,
  firstDay,
  paymentsSetup,
  isFromReeent,
  nextStep,
  today,
  now,
  showPlaces,
  showPreparation,
}: HomeViewProps) => {
  const isNew = storeState === "virgin" || storeState === "building";

  return (
    // The cards sit side by side only when the content area is wide enough —
    // the sidebar, open or folded, changes that more than the screen does.
    // Side by side, they fill the frame's height and scroll inside; stacked,
    // the page scrolls. The frame is the viewport minus its header and
    // paddings, a floor rather than a ceiling: the cards never get less than
    // 30rem, so a tall banner above them makes the page scroll instead of
    // squeezing the cards until their content spills out. Under the cards,
    // the same gutter as on their sides: the frame's own bottom padding
    // (24px) is brought back to it (16px).
    <div className="@container/home md:-mb-[calc(var(--space-xxl)-var(--dashboard-gutter))]">
      <div className="flex flex-col gap-xl sm:gap-xxl @min-[55rem]/home:min-h-[max(34rem,calc(100svh-5rem-2*var(--dashboard-gutter)))]">
        {/* The greeting and its address on the left, the month's figures in
            the room on the right, centred on them; short of room, the
            figures go under the greeting. */}
        <div
          data-home-head
          className="flex flex-wrap items-center justify-between gap-x-xxl gap-y-xl"
        >
          <div data-home-greeting className="flex min-w-0 flex-col gap-xl">
            <HomeHeader firstName={firstName} timeOfDay={timeOfDay} />
            {/* The first-day path has its own "share" step. */}
            {firstDay === null && <HomeShopLine iconUrl={storeIconUrl} />}
          </div>
          {/* Once a reservation exists: a month of zeros says nothing yet. */}
          {!isNew && metrics.totalReservations > 0 && <MonthSummary metrics={metrics} />}
        </div>

        {/* The next steps (docs/product/accueil-prochaine-etape.md), in the
            offers' row above the cards. */}
        <HomeOffersRow>{nextStep}</HomeOffersRow>

        <div
          className={cn(
            "grid gap-xl @min-[55rem]/home:min-h-[30rem] @min-[55rem]/home:grow @min-[55rem]/home:basis-0 @min-[55rem]/home:grid-rows-[minmax(0,1fr)] lg:gap-xxl",
            showRequests && "@min-[55rem]/home:grid-cols-2",
          )}
        >
          {showRequests && (
            <PendingRequestsCard
              pending={pending}
              pastPendingCount={pastPendingCount}
              pendingCount={metrics.pendingReservations}
              firstDay={firstDay}
              storeSlug={storeSlug}
              hasPriorityAction={isFromReeent && paymentsSetup !== null}
              paymentsSetup={paymentsSetup}
              isFromReeent={isFromReeent}
              now={now}
            />
          )}
          <TodayCard
            storeState={storeState}
            metrics={metrics}
            departures={departures}
            returns={returns}
            hasHandledToday={hasHandledToday}
            overdue={overdue}
            week={week}
            nextActivity={nextActivity}
            today={today}
            now={now}
            showPlaces={showPlaces}
            showPreparation={showPreparation}
          />
        </div>
      </div>
    </div>
  );
};

import type { FirstDayPath } from "@/lib/dashboard/util.first-day-path";
import type { PaymentsSetupState } from "@/lib/dashboard/util.payments-setup";
import type { TimeOfDay } from "@/lib/dashboard/util.store-day";
import { cn } from "@louez/utils";

import type { McpEndpoint } from "@/lib/agent-connections/mcp-endpoint";

import { AgentAssistantNotice } from "./agent-assistant-notice";
import { HomeHeader } from "./home-header";
import { HomeShopLine } from "./home-shop-line";
import type {
  HomeCalendarDay,
  HomeCohortNotice,
  HomeNextActivity,
  HomeReservation,
  OverdueHomeReservation,
  PendingHomeReservation,
  StoreMetrics,
  StoreState,
} from "./home-types";
import { MonthSummary } from "./month-summary";
import { PendingRequestsCard } from "./pending-requests-card";
import { ReeentOfferBanner } from "./reeent-offer-banner";
import { ReeentPaymentsBanner } from "./reeent-payments-banner";
import { TodayCard } from "./today-card";

export interface HomeViewProps {
  firstName: string;
  timeOfDay: TimeOfDay;
  storeState: StoreState;
  metrics: StoreMetrics;
  storeSlug: string;
  storeName: string;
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
  /** The reeent launch offer, when the reeent banner does not carry it. */
  cohortNotice: HomeCohortNotice | null;
  isFromReeent: boolean;
  /** The offer to connect an AI assistant, as main shows it; null once closed or connected. */
  agentAssistant: McpEndpoint | null;
  /** reeent's home, linked from its name in the banners; null without a marketplace. */
  reeentUrl: string | null;
  /** Start of the store's today and "now", both server-side. */
  today: Date;
  now: Date;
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
  storeName,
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
  cohortNotice,
  isFromReeent,
  agentAssistant,
  reeentUrl,
  today,
  now,
}: HomeViewProps) => {
  const isNew = storeState === "virgin" || storeState === "building";

  return (
    // The cards sit side by side only when the content area is wide enough —
    // the sidebar, open or folded, changes that more than the screen does.
    // Side by side, they fill the frame's height and scroll inside; stacked,
    // the page scrolls. The frame is the viewport minus its header and
    // paddings; under 34rem of height the page scrolls instead of squeezing.
    <div className="@container/home">
      <div className="flex flex-col gap-4 sm:gap-5 @min-[55rem]/home:h-[max(34rem,calc(100svh-8.5rem))]">
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1.5">
            <HomeHeader firstName={firstName} timeOfDay={timeOfDay} />
            {/* Once a reservation exists: a month of zeros says nothing yet. */}
            {!isNew && metrics.totalReservations > 0 && <MonthSummary metrics={metrics} />}
          </div>
          {/* The first-day path has its own "share" step. */}
          {firstDay === null && <HomeShopLine />}
        </div>

        {/* The offers — an AI assistant to set the store up, then reeent —
            as tiles aligned on the card columns below: side by side when the
            cards are, one alone keeps a column's width. reeent shows one
            banner at most: a store waiting on Stripe is not listed there yet,
            and that banner carries the offer; otherwise the offer. */}
        <div className="grid gap-4 empty:hidden lg:gap-5 *:only:col-span-full @min-[55rem]/home:grid-cols-2">
          {agentAssistant && <AgentAssistantNotice {...agentAssistant} />}
          {isFromReeent && paymentsSetup ? (
            <ReeentPaymentsBanner state={paymentsSetup} reeentUrl={reeentUrl} />
          ) : (
            cohortNotice && <ReeentOfferBanner notice={cohortNotice} reeentUrl={reeentUrl} />
          )}
        </div>

        <div
          className={cn(
            "grid gap-4 @min-[55rem]/home:min-h-0 @min-[55rem]/home:flex-1 @min-[55rem]/home:grid-rows-[minmax(0,1fr)] lg:gap-5",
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
              storeName={storeName}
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
          />
        </div>
      </div>
    </div>
  );
};

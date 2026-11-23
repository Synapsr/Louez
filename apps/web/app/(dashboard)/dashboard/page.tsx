import { auth } from "@/lib/auth";
import { getCurrentStore } from "@/lib/store-context";
import { getMarketplaceChannelState, getMarketplaceCohortStatus } from "@louez/api/services";
import { storeHasAgentConnection } from "@louez/api/services/agent-grants";
import { salesStore, type SalesStore } from "@louez/api/services/sales-analytics";
import { db, reservations, users } from "@louez/db";
import type { StoreSettings } from "@louez/types";
import { and, asc, count, eq, gte, inArray, lt, or } from "drizzle-orm";
import { env } from "@/env";
import { parseDismissedNotices, type DismissibleNoticeId } from "@louez/api/contracts/dismissed-notices";
import {
  awaitsOwnerDecisionSql,
  getStoreMetrics,
  determineStoreState,
} from "@/lib/dashboard/metrics";
import type { OnlinePaymentsStep } from "@/lib/dashboard/setup-progress";
import { getFirstDayPath } from "@/lib/dashboard/util.first-day-path";
import { OVERDUE_ROWS_MAX } from "@/lib/dashboard/util.overdue-summary";
import { getPaymentsSetupState, shouldShowRequestsCard } from "@/lib/dashboard/util.payments-setup";
import { getPendingUrgency } from "@/lib/dashboard/util.pending-urgency";
import {
  getStoreDay,
  getStoreDayOffset,
  getStoreDayStart,
  type StoreDay,
} from "@/lib/dashboard/util.store-day";
import { getMcpEndpoint } from "@/lib/agent-connections/mcp-endpoint";
import { getIntendedReservationMode, isStripeChargeable } from "@/lib/reservation-mode";
import { REEENT_SIGNUP_ORIGIN } from "@/lib/utils/signup-origin";
import {
  HomeView,
  ReservationsCalendarPrefetch,
  shouldOfferAgentAssistant,
  type HomeCalendarDay,
  type HomeCohortNotice,
  type HomeNextActivity,
  type OverdueHomeReservation,
} from "@/components/dashboard/home";

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

/**
 * Rows loaded per list. Side by side the cards scroll through all of them;
 * stacked, they show the first few and link to the rest.
 */
const TODAY_LIST_LIMIT = 30;
const PENDING_LIST_LIMIT = 20;
/** The week calendar: today and the six days after it. */
const WEEK_DAY_COUNT = 7;
/** Enough rows to count a week of hand-overs and returns by day. */
const WEEK_ROWS_LIMIT = 2000;

const listRelations = {
  customer: true,
  items: {
    with: {
      product: true,
    },
  },
} as const;

// =============================================================================
// Data Fetching Functions
// =============================================================================

async function getTodaysDeparturesList(storeId: string, day: StoreDay) {
  const rows = await db.query.reservations.findMany({
    where: and(
      eq(reservations.storeId, storeId),
      eq(reservations.status, "confirmed"),
      gte(reservations.startDate, day.todayStart),
      lt(reservations.startDate, day.tomorrowStart),
    ),
    with: listRelations,
    orderBy: [asc(reservations.startDate)],
    limit: TODAY_LIST_LIMIT,
  });

  // Still `confirmed` past its pickup time means nobody came for it — or nobody
  // recorded that they did. Either way it is the row that needs the owner, so
  // it is flagged rather than hidden.
  return rows.map((row) => ({ ...row, isOverdue: row.startDate < day.now }));
}

async function getTodaysReturnsList(storeId: string, day: StoreDay) {
  const rows = await db.query.reservations.findMany({
    where: and(
      eq(reservations.storeId, storeId),
      eq(reservations.status, "ongoing"),
      gte(reservations.endDate, day.todayStart),
      lt(reservations.endDate, day.tomorrowStart),
    ),
    with: listRelations,
    orderBy: [asc(reservations.endDate)],
    limit: TODAY_LIST_LIMIT,
  });

  // Same reading on the way back: still `ongoing` past its return time means
  // the gear is not back yet.
  return rows.map((row) => ({ ...row, isOverdue: row.endDate < day.now }));
}

/** Hand-overs and returns recorded today, late or on time: the day's done work. */
async function getHandledTodayCount(storeId: string, day: StoreDay) {
  const handledToday = (column: typeof reservations.pickedUpAt | typeof reservations.returnedAt) =>
    and(gte(column, day.todayStart), lt(column, day.tomorrowStart));
  const [row] = await db
    .select({ count: count() })
    .from(reservations)
    .where(
      and(
        eq(reservations.storeId, storeId),
        or(handledToday(reservations.pickedUpAt), handledToday(reservations.returnedAt)),
      ),
    );
  return row?.count ?? 0;
}

/**
 * The oldest of what previous days left behind, per kind: enough to list them
 * when there are few, and to date the oldest when they are summed up.
 */
async function getOverdueList(storeId: string, day: StoreDay): Promise<OverdueHomeReservation[]> {
  const [returns, departures] = await Promise.all([
    db.query.reservations.findMany({
      where: and(
        eq(reservations.storeId, storeId),
        eq(reservations.status, "ongoing"),
        lt(reservations.endDate, day.todayStart),
      ),
      with: listRelations,
      orderBy: [asc(reservations.endDate)],
      limit: OVERDUE_ROWS_MAX,
    }),
    db.query.reservations.findMany({
      where: and(
        eq(reservations.storeId, storeId),
        eq(reservations.status, "confirmed"),
        lt(reservations.startDate, day.todayStart),
      ),
      with: listRelations,
      orderBy: [asc(reservations.startDate)],
      limit: OVERDUE_ROWS_MAX,
    }),
  ]);

  // Gear out of the shop is the real risk: returns lead.
  return [
    ...returns.map((row) => ({ ...row, overdueKind: "return" as const, dueAt: row.endDate })),
    ...departures.map((row) => ({
      ...row,
      overdueKind: "departure" as const,
      dueAt: row.startDate,
    })),
  ];
}

/**
 * Requests waiting on the owner, the ones that start soonest first: their
 * answer is the most urgent. Online checkouts underway are not the owner's.
 * Those whose start has already passed can no longer be honoured as asked:
 * only counted, so they never push the live ones out of sight.
 */
async function getPendingReservationsList(storeId: string, day: StoreDay) {
  const [rows, [past]] = await Promise.all([
    db.query.reservations.findMany({
      where: and(
        eq(reservations.storeId, storeId),
        awaitsOwnerDecisionSql(),
        gte(reservations.startDate, day.now),
      ),
      with: listRelations,
      orderBy: [asc(reservations.startDate), asc(reservations.createdAt)],
      limit: PENDING_LIST_LIMIT,
    }),
    db
      .select({ count: count() })
      .from(reservations)
      .where(
        and(
          eq(reservations.storeId, storeId),
          awaitsOwnerDecisionSql(),
          lt(reservations.startDate, day.now),
        ),
      ),
  ]);

  return {
    rows: rows.map((row) => ({ ...row, urgency: getPendingUrgency(day, row.startDate) })),
    pastCount: past?.count ?? 0,
  };
}

/** Today and the six days after it, counted per day, as the week calendar draws them. */
async function getWeekCalendar(
  storeId: string,
  day: StoreDay,
  today: { departures: number; returns: number },
): Promise<HomeCalendarDay[]> {
  const weekEnd = getStoreDayStart(day, WEEK_DAY_COUNT);
  const [starts, ends] = await Promise.all([
    db
      .select({ at: reservations.startDate })
      .from(reservations)
      .where(
        and(
          eq(reservations.storeId, storeId),
          eq(reservations.status, "confirmed"),
          gte(reservations.startDate, day.tomorrowStart),
          lt(reservations.startDate, weekEnd),
        ),
      )
      .limit(WEEK_ROWS_LIMIT),
    db
      .select({ at: reservations.endDate })
      .from(reservations)
      .where(
        and(
          eq(reservations.storeId, storeId),
          inArray(reservations.status, ["confirmed", "ongoing"]),
          gte(reservations.endDate, day.tomorrowStart),
          lt(reservations.endDate, weekEnd),
        ),
      )
      .limit(WEEK_ROWS_LIMIT),
  ]);

  // Today's counts come from the agenda's own figures, so the two always agree.
  const week = emptyWeek(day);
  week[0] = { ...week[0], ...today };
  for (const row of starts) {
    const target = week[getStoreDayOffset(day, row.at)];
    if (target) target.departures += 1;
  }
  for (const row of ends) {
    const target = week[getStoreDayOffset(day, row.at)];
    if (target) target.returns += 1;
  }
  return week;
}

const emptyWeek = (day: StoreDay): HomeCalendarDay[] =>
  Array.from({ length: WEEK_DAY_COUNT }, (_, offset) => ({
    date: getStoreDayStart(day, offset),
    departures: 0,
    returns: 0,
  }));

/**
 * For a day with nothing planned: the next day that has something — within
 * the week calendar, or the first one after it.
 */
async function getNextActivity(
  storeId: string,
  day: StoreDay,
  week: HomeCalendarDay[],
): Promise<HomeNextActivity | null> {
  const inWeek = week.slice(1).find((entry) => entry.departures + entry.returns > 0);
  if (inWeek) return inWeek;

  const weekEnd = getStoreDayStart(day, WEEK_DAY_COUNT);
  const [nextStart, nextEnd] = await Promise.all([
    db
      .select({ at: reservations.startDate })
      .from(reservations)
      .where(
        and(
          eq(reservations.storeId, storeId),
          eq(reservations.status, "confirmed"),
          gte(reservations.startDate, weekEnd),
        ),
      )
      .orderBy(asc(reservations.startDate))
      .limit(1),
    db
      .select({ at: reservations.endDate })
      .from(reservations)
      .where(
        and(
          eq(reservations.storeId, storeId),
          inArray(reservations.status, ["confirmed", "ongoing"]),
          gte(reservations.endDate, weekEnd),
        ),
      )
      .orderBy(asc(reservations.endDate))
      .limit(1),
  ]);
  const candidates = [nextStart[0]?.at, nextEnd[0]?.at].filter((at): at is Date => Boolean(at));
  if (candidates.length === 0) return null;
  const first = new Date(Math.min(...candidates.map((at) => at.getTime())));
  return { date: getStoreDayStart(day, getStoreDayOffset(day, first)) };
}

/**
 * The launch-cohort line: the earned waiver, or the seats still open. A reeent
 * store that has not earned it yet does not get the seats pitch: it already
 * signed up, and its banner carries the offer while it waits on Stripe.
 */
async function getCohortNotice(
  storeId: string,
  isFromReeent: boolean,
  dismissedNoticeIds: DismissibleNoticeId[],
): Promise<HomeCohortNotice | null> {
  // The channel lookup must never take the home down.
  try {
    const [channelState, cohort] = await Promise.all([
      getMarketplaceChannelState({ storeId }),
      getMarketplaceCohortStatus(env.REEENT_LAUNCH_COHORT_SIZE),
    ]);
    const lifetimeFeeWaiverAt = channelState.channel?.lifetimeFeeWaiverAt ?? null;
    if (lifetimeFeeWaiverAt === null && isFromReeent) return null;
    // Same public listing as the sidebar's "Voir ma page reeent" (dashboard layout).
    const listingUrl =
      env.MARKETPLACE_URL && channelState.channel?.status === "published"
        ? new URL(`/fr/go/louez/${storeId}`, env.MARKETPLACE_URL).toString()
        : null;
    return {
      lifetimeFeeWaiverAt,
      cohortRank: channelState.channel?.cohortRank ?? null,
      remaining: cohort.remaining,
      total: cohort.total,
      listingUrl,
      dismissedNoticeIds,
    };
  } catch {
    return null;
  }
}

interface DashboardContentProps {
  storeId: string;
  /** The store and its current currency, the one its revenue is counted in. */
  sales: SalesStore;
  storeSlug: string;
  storeName: string;
  firstName: string;
  userId: string | undefined;
  day: StoreDay;
  isFromReeent: boolean;
  onlinePaymentsStep: OnlinePaymentsStep;
  stripeAccountId: string | null;
  stripeOnboardingComplete: boolean | null;
}

async function DashboardContent({
  storeId,
  sales,
  storeSlug,
  storeName,
  firstName,
  userId,
  day,
  isFromReeent,
  onlinePaymentsStep,
  stripeAccountId,
  stripeOnboardingComplete,
}: DashboardContentProps) {
  const [
    metrics,
    departures,
    returns,
    handledTodayCount,
    overdue,
    pendingList,
    user,
    hasAgentConnection,
  ] = await Promise.all([
    getStoreMetrics(sales, day),
    getTodaysDeparturesList(storeId, day),
    getTodaysReturnsList(storeId, day),
    getHandledTodayCount(storeId, day),
    getOverdueList(storeId, day),
    getPendingReservationsList(storeId, day),
    userId
      ? db.query.users.findFirst({
          columns: { dismissedNotices: true },
          where: eq(users.id, userId),
        })
      : null,
    storeHasAgentConnection(storeId),
  ]);
  const dismissed = parseDismissedNotices(user?.dismissedNotices);
  const pending = pendingList.rows;
  const hasPending = pending.length > 0 || pendingList.pastCount > 0;

  const storeState = determineStoreState(metrics);
  const isNew = storeState === "virgin" || storeState === "building";
  const paymentsSetup = getPaymentsSetupState({
    onlinePaymentsStep,
    stripeAccountId,
    stripeOnboardingComplete,
  });
  // Until the first request, the requests card walks the store to it.
  const firstDay =
    isNew && !hasPending
      ? getFirstDayPath({
          activeProductCount: metrics.activeProductCount,
          onlinePaymentsStep,
          paymentsSetup,
          isFromReeent,
        })
      : null;
  const showRequests = shouldShowRequestsCard({
    paysOnline: onlinePaymentsStep === "done",
    actionablePendingCount: metrics.pendingReservations,
    hasFirstDayPath: firstDay !== null,
  });
  const todayCounts = { departures: metrics.todaysDepartures, returns: metrics.todaysReturns };

  const [week, cohortNotice] = await Promise.all([
    isNew ? emptyWeek(day) : getWeekCalendar(storeId, day, todayCounts),
    // A reeent store waiting on Stripe has its own banner, which carries the offer.
    isFromReeent && paymentsSetup !== null
      ? null
      : getCohortNotice(storeId, isFromReeent, dismissed),
  ]);
  // Today's empty state names it, and so does any quiet day picked in the week.
  const nextActivity = isNew ? null : await getNextActivity(storeId, day, week);

  return (
    <>
      {!isNew && <ReservationsCalendarPrefetch />}
      <HomeView
        firstName={firstName}
        timeOfDay={day.timeOfDay}
        storeState={storeState}
        metrics={metrics}
        storeSlug={storeSlug}
        storeName={storeName}
        showRequests={showRequests}
        pending={pending}
        pastPendingCount={pendingList.pastCount}
        departures={departures}
        returns={returns}
        hasHandledToday={handledTodayCount > 0}
        overdue={overdue}
        week={week}
        nextActivity={nextActivity}
        firstDay={firstDay}
        paymentsSetup={paymentsSetup}
        cohortNotice={cohortNotice}
        agentAssistant={
          shouldOfferAgentAssistant({ dismissedNoticeIds: dismissed, hasAgentConnection })
            ? getMcpEndpoint()
            : null
        }
        isFromReeent={isFromReeent}
        reeentUrl={env.MARKETPLACE_URL ?? null}
        today={day.todayStart}
        now={day.now}
      />
    </>
  );
}

// =============================================================================
// Main Page Component
// =============================================================================

export default async function DashboardHomePage() {
  const store = await getCurrentStore();
  if (!store) return null;

  const session = await auth();
  const firstName = session?.user?.name?.split(" ")[0] || "";
  const settings: StoreSettings | null = store.settings;

  // Same reading as the sidebar's setup list (dashboard layout).
  const onlinePaymentsStep: OnlinePaymentsStep =
    getIntendedReservationMode(store) === "payment"
      ? isStripeChargeable(store)
        ? "done"
        : "todo"
      : "hidden";

  return (
    <DashboardContent
      storeId={store.id}
      sales={salesStore(store)}
      storeSlug={store.slug}
      storeName={store.name}
      firstName={firstName}
      userId={session?.user?.id}
      day={getStoreDay(new Date(), settings?.timezone)}
      isFromReeent={store.signupOrigin === REEENT_SIGNUP_ORIGIN}
      onlinePaymentsStep={onlinePaymentsStep}
      stripeAccountId={store.stripeAccountId}
      stripeOnboardingComplete={store.stripeOnboardingComplete}
    />
  );
}

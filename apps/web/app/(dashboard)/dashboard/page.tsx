import { Suspense } from "react";

import { auth } from "@/lib/auth";
import { getCurrentStore, type StoreWithFullData } from "@/lib/store-context";
import { getMarketplaceChannelState, getMarketplaceCohortStatus } from "@louez/api/services";
import { storeHasAgentConnection } from "@louez/api/services/agent-grants";
import { getReceiptTotals, salesStore, type SalesStore } from "@louez/api/services/sales-analytics";
import { db, excludeTestReservations, reservations, storeLocations, users } from "@louez/db";
import type { StoreSettings } from "@louez/types";
import { and, asc, count, eq, gte, inArray, lt, or } from "drizzle-orm";
import { env } from "@/env";
import {
  parseDismissedNotices,
  type DismissibleNoticeId,
} from "@louez/api/contracts/dismissed-notices";
import type { GetTestReservationOutput } from "@louez/api/contracts/test-reservations";
import type { VisibilityView } from "@louez/api/contracts/visibility";
import type { LaunchChecklistView } from "@louez/api/contracts/launch";
import {
  nextVisibilityStep,
  shouldOfferVisibilityGuide,
} from "@/components/dashboard/visibility/util.visibility-steps";
import { serverApi } from "@/lib/api/server-api";
import { isBillingEnabled } from "@/lib/billing/mode";
import {
  pendingReservationSql,
  overdueDepartureSql,
  overdueReturnSql,
} from "@louez/api/services/store-metrics";
import { getHomeMetrics, determineStoreState } from "@/lib/dashboard/metrics";
import { getOnlinePaymentsStep } from "@/lib/dashboard/online-payments-step";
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
import { offersOnlinePayments, offersStripeConnect } from "@/lib/payments/offered-services";
import { REEENT_SIGNUP_ORIGIN } from "@/lib/utils/signup-origin";
import {
  HomeNextStep,
  HomeView,
  ReservationsCalendarPrefetch,
  TEST_RESERVATION_NOTICE_ID,
  canClaimLaunchSeat,
  isEstablishedStore,
  pickHomeNextSteps,
  StripeMigrationBannerSection,
  TimezoneConfirmationBanner,
  shouldOfferAgentAssistant,
  type HomeCalendarDay,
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

// The test reservation has its own card (test-reservations): every read of
// the home leaves it out, as the metrics do.

async function getTodaysDeparturesList(storeId: string, day: StoreDay) {
  const rows = await db.query.reservations.findMany({
    where: and(
      eq(reservations.storeId, storeId),
      excludeTestReservations(),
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
      excludeTestReservations(),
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

/**
 * The store offers more than its own address to pick up and return (the
 * checkout's choice of places, `multiLocationEnabled`, with at least one
 * other active place): the agenda then says where each row happens.
 */
async function hasSeveralPlaces(storeId: string, multiLocationEnabled: boolean) {
  if (!multiLocationEnabled) return false;
  const [row] = await db
    .select({ count: count() })
    .from(storeLocations)
    .where(and(eq(storeLocations.storeId, storeId), eq(storeLocations.isActive, true)));
  return (row?.count ?? 0) > 0;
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
        excludeTestReservations(),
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
        excludeTestReservations(),
        overdueReturnSql(day.todayStart),
      ),
      with: listRelations,
      orderBy: [asc(reservations.endDate)],
      limit: OVERDUE_ROWS_MAX,
    }),
    db.query.reservations.findMany({
      where: and(
        eq(reservations.storeId, storeId),
        excludeTestReservations(),
        overdueDepartureSql(day.todayStart),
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
        excludeTestReservations(),
        pendingReservationSql(),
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
          excludeTestReservations(),
          pendingReservationSql(),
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
          excludeTestReservations(),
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
          excludeTestReservations(),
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
          excludeTestReservations(),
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
          excludeTestReservations(),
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
 * Where the store stands with reeent's launch cohort: its channel and the
 * seats still open. The channel lookup must never take the home down: on a
 * failed read the home simply offers no seat.
 */
async function getLaunchCohort(storeId: string) {
  try {
    const [channelState, cohort] = await Promise.all([
      getMarketplaceChannelState({ storeId }),
      getMarketplaceCohortStatus(env.REEENT_LAUNCH_COHORT_SIZE),
    ]);
    return { channel: channelState.channel, remaining: cohort.remaining };
  } catch {
    return null;
  }
}

interface DashboardContentProps {
  storeId: string;
  /** The store and its current currency, the one its revenue is counted in. */
  sales: SalesStore;
  storeSlug: string;
  /** Its favicon, else its logo: the mark beside its address on the home. */
  storeIconUrl: string | null;
  firstName: string;
  day: StoreDay;
  isFromReeent: boolean;
  onlinePaymentsStep: OnlinePaymentsStep;
  /** Something can open the store's payments online where it is. */
  onlinePaymentsOffered: boolean;
  /** Louez's own Stripe is one of them. */
  stripeOffered: boolean;
  stripeAccountId: string | null;
  stripeOnboardingComplete: boolean | null;
  launchChecklist: LaunchChecklistView;
  dismissedNoticeIds: DismissibleNoticeId[];
  /** The test reservation's card, or null when the store does not need it. */
  testReservation: GetTestReservationOutput | null;
  /** The "Se faire connaître" guide's card, or null when it is not offered. */
  visibility: VisibilityView | null;
  /** The user owns the store, so may be offered a plan (the billing pages are the owner's). */
  isStoreOwner: boolean;
  /** A demo store (lib/demo): no marketplace seat nor agent to offer. */
  isDemoStore: boolean;
  /** The checkout offers a choice of pickup and return places. */
  multiLocationEnabled: boolean;
  /** The store marks reservations prepared: today's departures say which are. */
  preparationEnabled: boolean;
  /** What the offer of the store's own Stripe account reads of the store and the member. */
  stripeMigration: Pick<
    StoreWithFullData,
    "id" | "stripeAccountId" | "role" | "stripeMigrationBannerDismissedAt"
  >;
  /** The zone the store got from its country, as long as nobody has confirmed it. */
  timezoneToConfirm: { country: string; timezone: string } | null;
}

async function DashboardContent({
  storeId,
  sales,
  storeSlug,
  storeIconUrl,
  firstName,
  day,
  isFromReeent,
  onlinePaymentsStep,
  onlinePaymentsOffered,
  stripeOffered,
  stripeAccountId,
  stripeOnboardingComplete,
  launchChecklist,
  dismissedNoticeIds,
  testReservation,
  visibility,
  isStoreOwner,
  isDemoStore,
  multiLocationEnabled,
  preparationEnabled,
  stripeMigration,
  timezoneToConfirm,
}: DashboardContentProps) {
  const [
    metrics,
    departures,
    returns,
    handledTodayCount,
    overdue,
    pendingList,
    hasAgentConnection,
    allTimeReceipts,
    launchCohort,
    showPlaces,
  ] = await Promise.all([
    getHomeMetrics(sales, day),
    getTodaysDeparturesList(storeId, day),
    getTodaysReturnsList(storeId, day),
    getHandledTodayCount(storeId, day),
    getOverdueList(storeId, day),
    getPendingReservationsList(storeId, day),
    storeHasAgentConnection(storeId),
    // A rental payment received makes the store established (isEstablishedStore).
    getReceiptTotals(sales, { end: day.now }),
    getLaunchCohort(storeId),
    hasSeveralPlaces(storeId, multiLocationEnabled),
  ]);
  const pending = pendingList.rows;
  const hasPending = pending.length > 0 || pendingList.pastCount > 0;

  const storeState = determineStoreState(metrics);
  const isNew = storeState === "virgin" || storeState === "building";
  const paymentsSetup = getPaymentsSetupState({
    onlinePaymentsStep,
    // reeent lists a store on Stripe only: its card offers nothing else.
    stripeOffered: stripeOffered || isFromReeent,
    stripeAccountId,
    stripeOnboardingComplete,
  });
  // Until the first request, the requests card walks the store to it.
  const firstDay =
    isNew && !hasPending
      ? getFirstDayPath({
          activeProductCount: metrics.activeProductCount,
          onlinePaymentsStep,
          onlinePaymentsOffered,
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

  const billingEnabled = isBillingEnabled();
  const assistant =
    !isDemoStore && shouldOfferAgentAssistant({ dismissedNoticeIds, hasAgentConnection })
      ? getMcpEndpoint()
      : null;
  const launchSeatOpen =
    !isDemoStore &&
    launchCohort !== null &&
    canClaimLaunchSeat({
      billingEnabled,
      isFromReeent,
      hasLifetimeFeeWaiver: Boolean(launchCohort.channel?.lifetimeFeeWaiverAt),
      publishedOnReeent: Boolean(launchCohort.channel?.publishedAt),
      remainingSeats: launchCohort.remaining,
      dismissedNoticeIds,
    });
  // Until the first request, the requests card walks the store to its first product.
  const firstDayPathShown = showRequests && firstDay !== null;
  // Two guidance cards at most, side by side, or a featured one alone
  // (docs/product/accueil-prochaine-etape.md).
  const nextSteps = pickHomeNextSteps({
    dismissedNoticeIds,
    reeentAwaitsStripe: isFromReeent && onlinePaymentsStep === "todo",
    hasActiveProduct: launchChecklist.catalog.hasActiveProduct,
    firstProductOnRequestsCard: firstDayPathShown,
    established: isEstablishedStore({ ...metrics, allTimeRevenue: allTimeReceipts.revenue }),
    hasRealReservation: launchChecklist.milestones?.firstReservation ?? false,
    testReservationStatus: testReservation?.reservation?.status ?? null,
    canOfferPlan: isStoreOwner && billingEnabled,
    visibilityHasNextStep: visibility !== null && nextVisibilityStep(visibility.steps) !== null,
    agentAssistantOffered: assistant !== null,
    launchSeatOpen,
  });

  const week = isNew ? emptyWeek(day) : await getWeekCalendar(storeId, day, todayCounts);
  // Today's empty state names it, and so does any quiet day picked in the week.
  const nextActivity = isNew ? null : await getNextActivity(storeId, day, week);
  const nextStepProps = {
    storeId,
    paymentsSetup,
    reeentUrl: env.MARKETPLACE_URL ?? null,
    assistant,
    testReservation,
    visibility,
    launchOfferSeats: launchSeatOpen && launchCohort ? launchCohort.remaining : null,
  };

  return (
    <>
      {!isNew && <ReservationsCalendarPrefetch />}
      {/* The offer of the store's own Stripe account streams in: Stripe never holds the home back. */}
      {!isDemoStore && (
        <div className="mb-xl empty:hidden sm:mb-xxl">
          <Suspense fallback={null}>
            <StripeMigrationBannerSection store={stripeMigration} />
          </Suspense>
        </div>
      )}
      {timezoneToConfirm && !isDemoStore && (
        <div className="mb-xl empty:hidden sm:mb-xxl">
          <TimezoneConfirmationBanner {...timezoneToConfirm} />
        </div>
      )}
      <HomeView
        firstName={firstName}
        timeOfDay={day.timeOfDay}
        storeState={storeState}
        metrics={metrics}
        storeSlug={storeSlug}
        storeIconUrl={storeIconUrl}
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
        isFromReeent={isFromReeent}
        nextStep={<HomeNextStep choice={nextSteps} {...nextStepProps} />}
        today={day.todayStart}
        now={day.now}
        showPlaces={showPlaces}
        showPreparation={preparationEnabled}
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
  const userRow = session?.user?.id
    ? await db.query.users.findFirst({
        columns: { dismissedNotices: true },
        where: eq(users.id, session.user.id),
      })
    : undefined;
  const dismissedNoticeIds = parseDismissedNotices(userRow?.dismissedNotices);

  const api = await serverApi();
  const launchChecklist = await api.stores.getLaunchChecklist({});
  const [testReservation, visibility] = await Promise.all([
    // The test reservation's card: a product to book, no real reservation yet, not closed.
    launchChecklist.catalog.hasActiveProduct &&
    !launchChecklist.milestones?.firstReservation &&
    !dismissedNoticeIds.includes(TEST_RESERVATION_NOTICE_ID)
      ? api.testReservations.get({})
      : null,
    shouldOfferVisibilityGuide({
      online: launchChecklist.online,
      hasActiveProduct: launchChecklist.catalog.hasActiveProduct,
      dismissedNoticeIds,
    })
      ? api.visibility.get({})
      : null,
  ]);

  // Same reading as the sidebar's setup list (dashboard layout).
  const onlinePaymentsStep = getOnlinePaymentsStep(store);

  return (
    <DashboardContent
      storeId={store.id}
      sales={salesStore(store)}
      storeSlug={store.slug}
      storeIconUrl={store.faviconUrl || store.logoUrl || null}
      firstName={firstName}
      day={getStoreDay(new Date(), settings?.timezone)}
      isFromReeent={store.signupOrigin === REEENT_SIGNUP_ORIGIN}
      onlinePaymentsStep={onlinePaymentsStep}
      onlinePaymentsOffered={offersOnlinePayments(store)}
      stripeOffered={offersStripeConnect(store)}
      stripeAccountId={store.stripeAccountId}
      stripeOnboardingComplete={store.stripeOnboardingComplete}
      launchChecklist={launchChecklist}
      dismissedNoticeIds={dismissedNoticeIds}
      testReservation={testReservation}
      visibility={visibility}
      isStoreOwner={store.role === "owner"}
      isDemoStore={Boolean(store.demoVertical)}
      multiLocationEnabled={Boolean(settings?.delivery?.multiLocationEnabled)}
      preparationEnabled={settings?.reservationPreparationEnabled === true}
      stripeMigration={store}
      timezoneToConfirm={
        settings?.country && settings.timezone && !settings.timezoneConfirmed
          ? { country: settings.country, timezone: settings.timezone }
          : null
      }
    />
  );
}

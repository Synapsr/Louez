import { PendingDateChangeRequests } from "@/components/reservations/pending-date-change-requests";
import { Suspense } from "react";

import { getLocale } from "next-intl/server";

import { Skeleton } from "@louez/ui";

import { DevStatesMenu } from "@/components/dashboard/shared/dev-states-menu";
import {
  DEV_STATE_PARAM,
  DEV_STATES_ENABLED,
  parseDevState,
} from "@/components/dashboard/shared/util.dev-states";
import type { Locale } from "@/i18n/config";
import { serverApi } from "@/lib/api/server-api";
import { getStoreLimits, getStorePlan } from "@/lib/plan-limits";
import { getCurrentStore } from "@/lib/store-context";

import { parseReservationView } from "./calendar/calendar-query";
import { getCalendarProducts, getStoreHasReservations } from "./calendar/data";
import {
  RESERVATION_LIST_PARAM_KEYS,
  loadReservationListState,
  toReservationListInput,
} from "./reservations-list-query";
import {
  RESERVATIONS_DEV_LABELS,
  RESERVATIONS_DEV_LIMIT,
  RESERVATIONS_DEV_STATES,
  reservationsDevSample,
} from "./reservations-dev-samples";
import { ReservationsPageContent } from "./reservations-page-content";

// TODO: Cache Components adoption. Refactor this route so this opt-out can be removed.
// See: https://nextjs.org/docs/app/guides/migrating-to-cache-components
export const instant = false;

function ReservationsTableSkeleton() {
  return (
    <div className="space-y-xl">
      <div className="flex items-center gap-xl">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-10 w-32" />
      </div>
      <div className="corner-s edge-s">
        <div className="space-y-xl p-xl">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="flex items-center gap-xl">
              <Skeleton className="h-4 w-16" />
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-4 w-16" />
              <Skeleton className="h-6 w-20 corner-full" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

interface ReservationsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The first value of a search param, as the page reads `view` and the restore flag. */
function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function ReservationsPage({ searchParams }: ReservationsPageProps) {
  const store = await getCurrentStore();
  if (!store) return null;

  const params = await searchParams;
  const viewParam = firstParam(params.view);
  const shouldRestorePreferredView =
    !viewParam && firstParam(params.restorePreferredView) === "true";
  // Development only: the list in each of its states (`?devState=`).
  const devState = parseDevState(RESERVATIONS_DEV_STATES, firstParam(params[DEV_STATE_PARAM]));

  // A bare reservations URL starts on the calendar until the client restores
  // the store's preferred view. Home activity links can explicitly request the
  // same restoration with filters, while other list-specific deep links keep
  // opening the list. An explicit view always wins.
  const hasListParams =
    RESERVATION_LIST_PARAM_KEYS.some((key) => Boolean(firstParam(params[key]))) ||
    Boolean(firstParam(params.display)) ||
    // The dev states are the list's.
    devState !== "real";
  const view = viewParam
    ? parseReservationView(viewParam)
    : hasListParams && !shouldRestorePreferredView
      ? "list"
      : "calendar";

  const currency = store.settings?.currency || "EUR";
  const timezone = store.settings?.timezone;

  // Only the page the URL opens on is read here: every change after it
  // (filters, search, sort, page) is the client's, without a server round trip.
  // The client's query takes this page for the same input, so the same key.
  const listInput =
    view === "list" ? toReservationListInput(loadReservationListState(params)) : undefined;
  const initialListPromise = listInput
    ? serverApi().then((api) => api.reservations.list(listInput))
    : Promise.resolve(undefined);

  // Fetch the shared catalog with the rest of the page data so switching to
  // calendar or planning never needs another page navigation.
  const [limits, plan, calendarProducts, storeHasReservations, initialListPage] = await Promise.all(
    [
      getStoreLimits(store.id),
      getStorePlan(store.id),
      getCalendarProducts(store.id),
      getStoreHasReservations(store.id),
      initialListPromise,
    ],
  );

  const devSample =
    devState === "sample" || devState === "limit"
      ? reservationsDevSample((await getLocale()) as Locale)
      : undefined;

  return (
    <Suspense fallback={<ReservationsTableSkeleton />}>
      <PendingDateChangeRequests />
      <ReservationsPageContent
        view={view}
        restorePreferredView={!viewParam && (!hasListParams || shouldRestorePreferredView)}
        initialList={
          listInput && initialListPage
            ? { input: listInput, data: initialListPage, updatedAt: Date.now() }
            : undefined
        }
        calendarData={{ products: calendarProducts }}
        storeHasReservations={
          devState === "empty" ? false : devState === "real" ? storeHasReservations : true
        }
        storeId={store.id}
        limits={devState === "limit" ? RESERVATIONS_DEV_LIMIT : limits.reservationsThisMonth}
        planSlug={plan.slug}
        currency={currency}
        timezone={timezone}
        devState={devState}
        devSample={devSample}
        devStatesMenu={
          DEV_STATES_ENABLED ? (
            <DevStatesMenu state={devState} labels={RESERVATIONS_DEV_LABELS} />
          ) : undefined
        }
      />
    </Suspense>
  );
}

import { PendingDateChangeRequests } from "@/components/reservations/pending-date-change-requests";
import { Suspense } from "react";

import { Skeleton } from "@louez/ui";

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

  // A bare reservations URL starts on the calendar until the client restores
  // the store's preferred view. Home activity links can explicitly request the
  // same restoration with filters, while other list-specific deep links keep
  // opening the list. An explicit view always wins.
  const hasListParams =
    RESERVATION_LIST_PARAM_KEYS.some((key) => Boolean(firstParam(params[key]))) ||
    Boolean(firstParam(params.display));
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
        storeHasReservations={storeHasReservations}
        storeId={store.id}
        limits={limits.reservationsThisMonth}
        planSlug={plan.slug}
        currency={currency}
        timezone={timezone}
      />
    </Suspense>
  );
}

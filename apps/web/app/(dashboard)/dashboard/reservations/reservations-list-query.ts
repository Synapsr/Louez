// Imported from `nuqs/server`: the reservations page (a server component)
// reads the URL with these parsers too, and the client entry point is marked
// "use client".
import {
  createLoader,
  createParser,
  parseAsString,
  parseAsStringLiteral,
  type inferParserType,
} from "nuqs/server";

import {
  RESERVATION_LIST_OPERATIONS,
  RESERVATION_LIST_PERIODS,
  RESERVATION_LIST_STATUSES,
  RESERVATION_PAGE_DEFAULT,
  RESERVATION_PAGE_MAX,
  RESERVATION_PAGE_NUMBER_MAX,
  RESERVATION_PAYMENT_METHODS,
  RESERVATION_SEARCH_MAX,
  RESERVATION_SORT_DIRECTIONS,
  RESERVATION_SORTS,
  type ListReservationsInput,
  type ReservationSort,
} from "@louez/api/contracts/reservations";

/** A page or a page size: a whole number from 1, cut down to what the list takes. */
const parseAsPositiveInteger = (max: number) =>
  createParser({
    parse: (value) => {
      const parsed = Number.parseInt(value, 10);
      return Number.isInteger(parsed) && parsed >= 1 ? Math.min(parsed, max) : null;
    },
    serialize: String,
  });

/**
 * The reservations list's state, all in the URL: the server reads it for the
 * first page, the client for every change after it. The values come from the
 * list's contract, so a value the API would refuse reads as no filter. Page 1
 * and the default size stay out of the URL.
 */
export const reservationListParsers = {
  status: parseAsStringLiteral(RESERVATION_LIST_STATUSES),
  period: parseAsStringLiteral(RESERVATION_LIST_PERIODS),
  // From the home's « départs / retours du jour » links; no control of its own.
  operation: parseAsStringLiteral(RESERVATION_LIST_OPERATIONS),
  paymentMethod: parseAsStringLiteral(RESERVATION_PAYMENT_METHODS),
  search: parseAsString,
  sort: parseAsStringLiteral(RESERVATION_SORTS),
  sortDirection: parseAsStringLiteral(RESERVATION_SORT_DIRECTIONS),
  page: parseAsPositiveInteger(RESERVATION_PAGE_NUMBER_MAX).withDefault(1),
  pageSize: parseAsPositiveInteger(RESERVATION_PAGE_MAX).withDefault(RESERVATION_PAGE_DEFAULT),
};

export type ReservationListState = inferParserType<typeof reservationListParsers>;

export const RESERVATION_LIST_PARAM_KEYS = Object.keys(reservationListParsers) as Array<
  keyof ReservationListState
>;

export const loadReservationListState = createLoader(reservationListParsers);

/**
 * Everything that narrows the list, besides the search. `operation` has no
 * control of its own, so the reset is its only way out.
 */
export function hasReservationListFilters(state: ReservationListState): boolean {
  return Boolean(
    (state.status && state.status !== "all") ||
    state.period ||
    state.paymentMethod ||
    state.operation,
  );
}

/**
 * The list query's input for a URL state. The server's first page and the
 * client's query both come from here, so they share one query key.
 */
export function toReservationListInput(state: ReservationListState): ListReservationsInput {
  return {
    // The daily list: an archived reservation is in the archive's own page.
    archived: "exclude",
    status: state.status ?? undefined,
    period: state.period ?? undefined,
    operation: state.operation ?? undefined,
    paymentMethod: state.paymentMethod ?? undefined,
    search: state.search?.trim().slice(0, RESERVATION_SEARCH_MAX) || undefined,
    sort: state.sort ?? undefined,
    sortDirection: state.sortDirection ?? "desc",
    page: state.page,
    limit: state.pageSize,
  };
}

/** The list's sort in the URL as a table reads it: the start date, latest first, by default. */
export const toTableSorting = (
  state: Pick<ReservationListState, "sort" | "sortDirection">,
): Array<{ id: ReservationSort; desc: boolean }> => [
  { id: state.sort ?? "startDate", desc: (state.sortDirection ?? "desc") === "desc" },
];

/**
 * The list's sort for the sorting a table asks for: its first column, when
 * the list sorts by it; null otherwise.
 */
export function toListSort(
  sorting: ReadonlyArray<{ id: string; desc: boolean }>,
): { sort: ReservationSort; sortDirection: "asc" | "desc" } | null {
  const [first] = sorting;
  const sort = RESERVATION_SORTS.find((candidate) => candidate === first?.id);
  if (!first || !sort) return null;
  return { sort, sortDirection: first.desc ? "desc" : "asc" };
}

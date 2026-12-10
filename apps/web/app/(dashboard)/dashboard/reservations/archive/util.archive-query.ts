// Imported from `nuqs/server`: the archive's page, a server component, reads it too.
import { createLoader, parseAsInteger, parseAsString } from "nuqs/server";

import {
  RESERVATION_YEAR_MAX,
  RESERVATION_YEAR_MIN,
} from "@louez/api/contracts/reservation-archive";
import {
  RESERVATION_PAGE_MAX,
  RESERVATION_PAGE_NUMBER_MAX,
  RESERVATION_SEARCH_MAX,
  type ListReservationsInput,
} from "@louez/api/contracts/reservations";

/** Archived reservations per page, unless the URL asks for another size. */
export const ARCHIVE_PAGE_SIZE = 25;

/** What the archive's URL holds: its search, the rental year, the page and its size. */
export const archiveQueryParsers = {
  search: parseAsString.withDefault(""),
  year: parseAsInteger,
  page: parseAsInteger.withDefault(1),
  pageSize: parseAsInteger.withDefault(ARCHIVE_PAGE_SIZE),
};

export const loadArchiveQuery = createLoader(archiveQueryParsers);

export interface ArchiveQuery {
  search: string;
  year: number | null;
  page: number;
  pageSize: number;
}

const within = (value: number, min: number, max: number, fallback: number) =>
  Number.isInteger(value) && value >= min && value <= max ? value : fallback;

/** A search as the list takes it: trimmed, and cut at its longest. */
export const archiveSearch = (search: string) => search.trim().slice(0, RESERVATION_SEARCH_MAX);

/**
 * The list the archive asks for: archived reservations only, newest rental
 * first, with the URL's search, year and page, each kept within what the list
 * takes (a year out of range reads as every year, a search too long is cut).
 */
export function archiveListInput(query: ArchiveQuery): ListReservationsInput {
  const search = archiveSearch(query.search);
  const year =
    query.year !== null && within(query.year, RESERVATION_YEAR_MIN, RESERVATION_YEAR_MAX, 0)
      ? query.year
      : undefined;
  return {
    archived: "only",
    search: search || undefined,
    year,
    sortDirection: "desc",
    page: within(query.page, 1, RESERVATION_PAGE_NUMBER_MAX, 1),
    limit: within(query.pageSize, 1, RESERVATION_PAGE_MAX, ARCHIVE_PAGE_SIZE),
  };
}

/** Whether two inputs ask for the same page of the archive. */
export const sameArchiveInput = (a: ListReservationsInput, b: ListReservationsInput): boolean =>
  a.search === b.search && a.year === b.year && a.page === b.page && a.limit === b.limit;

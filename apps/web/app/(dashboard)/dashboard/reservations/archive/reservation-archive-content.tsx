"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";

import { useQuery } from "@tanstack/react-query";
import { Archive, ArrowLeft } from "lucide-react";
import { useTranslations } from "next-intl";
import { useQueryStates } from "nuqs";

import type { ListReservationsInput } from "@louez/api/contracts/reservations";
import { Button } from "@louez/ui";

import { useDebounce } from "@/hooks/use-debounce";
import { createDashboardReturnTo } from "@/lib/dashboard/util.reservation-navigation";
import { reservationsQueries } from "@/lib/queries/reservations.queries";

import { ReservationsPagination } from "../reservations-pagination";
import { ReservationArchiveFilters } from "./reservation-archive-filters";
import { ReservationArchiveList } from "./reservation-archive-list";
import type { ReservationArchivePage } from "./reservation-archive.types";
import { archiveListInput, archiveQueryParsers, sameArchiveInput } from "./util.archive-query";

interface ReservationArchiveContentProps {
  /** The input the server read the first page with. */
  initialInput: ListReservationsInput;
  initialData: ReservationArchivePage;
  /** The years archived rentals start in, newest first. */
  years: number[];
  timezone?: string;
}

const SEARCH_DEBOUNCE_MS = 300;

export const ReservationArchiveContent = ({
  initialInput,
  initialData,
  years,
  timezone,
}: ReservationArchiveContentProps) => {
  const t = useTranslations("dashboard.reservations.archive");
  const searchParams = useSearchParams();
  const [query, setQuery] = useQueryStates(archiveQueryParsers, { history: "replace" });
  const search = useDebounce(query.search, SEARCH_DEBOUNCE_MS);
  const input = archiveListInput({ ...query, search });

  const archiveQuery = useQuery({
    ...reservationsQueries.list(input),
    // The server's page is this input's only when it asked for the same one.
    initialData: sameArchiveInput(input, initialInput) ? initialData : undefined,
    placeholderData: (previous) => previous,
  });

  const page = archiveQuery.data;
  const filtered = Boolean(input.search || input.year);
  const returnTo = createDashboardReturnTo("/dashboard/reservations/archive", searchParams);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <Button
            variant="ghost"
            size="icon"
            className="shrink-0"
            aria-label={t("back")}
            render={<Link href="/dashboard/reservations?view=list" />}
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div className="min-w-0">
            <h1 className="text-xl font-bold tracking-tight sm:text-2xl">{t("title")}</h1>
            <p className="text-muted-foreground text-sm sm:text-base">{t("description")}</p>
          </div>
        </div>
      </div>

      <ReservationArchiveFilters
        search={query.search}
        year={input.year ?? null}
        years={years}
        onSearchChange={(value) => void setQuery({ search: value || null, page: null })}
        onYearChange={(value) => void setQuery({ year: value, page: null })}
      />

      {page && page.items.length === 0 && page.totalCount > 0 ? (
        // A page past the last one: a reservation restored from it, or an old link.
        <div className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-12 text-center">
          <p className="text-muted-foreground max-w-sm text-sm">{t("empty.pastLastPage")}</p>
          <Button variant="outline" className="mt-4" onClick={() => void setQuery({ page: null })}>
            {t("empty.firstPage")}
          </Button>
        </div>
      ) : page && page.items.length > 0 ? (
        <>
          <ReservationArchiveList items={page.items} timezone={timezone} returnTo={returnTo} />
          <ReservationsPagination
            totalCount={page.totalCount}
            currentPage={input.page ?? 1}
            currentPageSize={input.limit ?? 25}
          />
        </>
      ) : (
        <div className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-16 text-center">
          <div className="bg-muted mb-4 flex h-14 w-14 items-center justify-center rounded-full">
            <Archive className="text-muted-foreground h-7 w-7" />
          </div>
          <h2 className="text-lg font-semibold">
            {filtered ? t("empty.filteredTitle") : t("empty.title")}
          </h2>
          <p className="text-muted-foreground mt-2 max-w-sm text-sm">
            {filtered ? t("empty.filteredDescription") : t("empty.description")}
          </p>
        </div>
      )}
    </div>
  );
};

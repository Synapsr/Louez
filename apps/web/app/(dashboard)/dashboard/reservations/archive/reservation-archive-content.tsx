"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";

import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { useTranslations } from "next-intl";
import { useQueryStates } from "nuqs";

import type { ListReservationsInput } from "@louez/api/contracts/reservations";
import { Button } from "@louez/ui";
import { EmptyIllustration } from "@louez/ui/components/empty-illustration";
import {
  EmptyState,
  EmptyStateActions,
  EmptyStateContent,
  EmptyStateDescription,
  EmptyStateMedia,
  EmptyStateTitle,
} from "@louez/ui/components/empty-state";
import {
  PageHeader,
  PageHeaderBack,
  PageHeaderContent,
  PageHeaderDescription,
  PageHeaderTitle,
} from "@louez/ui/components/page-header";

import { nativeBackLinkProps } from "@/components/native/util.native-back";
import { Pagination } from "@/components/ui/pagination";

import { useDebounce } from "@/hooks/use-debounce";
import { createDashboardReturnTo } from "@/lib/dashboard/util.reservation-navigation";
import { reservationsQueries } from "@/lib/queries/reservations.queries";

import { ReservationArchiveFilters } from "./reservation-archive-filters";
import { ReservationArchiveList } from "./reservation-archive-list";
import type { ReservationArchivePage } from "./reservation-archive.types";
import {
  ARCHIVE_PAGE_SIZE,
  archiveListInput,
  archiveQueryParsers,
  sameArchiveInput,
} from "./util.archive-query";

interface ReservationArchiveContentProps {
  /** The input the server read the first page with. */
  initialInput: ListReservationsInput;
  initialData: ReservationArchivePage;
  /** The years archived rentals start in, newest first. */
  years: number[];
  timezone?: string;
}

const SEARCH_DEBOUNCE_MS = 300;
const ARCHIVE_PAGE_SIZES = [10, 25, 50] as const;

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
    <div className="space-y-xxl">
      <div className="space-y-l">
        <PageHeaderBack
          render={<Link href="/dashboard/reservations?view=list" {...nativeBackLinkProps} />}
        >
          <ArrowLeft className="size-4" />
          {t("back")}
        </PageHeaderBack>
        <PageHeader>
          <PageHeaderContent>
            <PageHeaderTitle>{t("title")}</PageHeaderTitle>
            <PageHeaderDescription>{t("description")}</PageHeaderDescription>
          </PageHeaderContent>
        </PageHeader>
      </div>

      <div className="space-y-xl">
        <ReservationArchiveFilters
          search={query.search}
          year={input.year ?? null}
          years={years}
          onSearchChange={(value) => void setQuery({ search: value || null, page: null })}
          onYearChange={(value) => void setQuery({ year: value, page: null })}
        />

        {page && page.items.length === 0 && page.totalCount > 0 ? (
          // A page past the last one: a reservation restored from it, or an old link.
          <EmptyState size="page" render={<section />} className="gap-xl">
            <EmptyStateMedia className="max-w-full">
              <EmptyIllustration variant="list" className="animate-enter" />
            </EmptyStateMedia>
            <EmptyStateContent className="flex max-w-sm flex-col items-center gap-s space-y-zero">
              <EmptyStateDescription>{t("empty.pastLastPage")}</EmptyStateDescription>
            </EmptyStateContent>
            <EmptyStateActions>
              <Button variant="outline" touch onClick={() => void setQuery({ page: null })}>
                {t("empty.firstPage")}
              </Button>
            </EmptyStateActions>
          </EmptyState>
        ) : page && page.items.length > 0 ? (
          <>
            <ReservationArchiveList items={page.items} timezone={timezone} returnTo={returnTo} />
            <Pagination
              page={input.page ?? 1}
              pageSize={input.limit ?? ARCHIVE_PAGE_SIZE}
              totalCount={page.totalCount}
              pageSizes={ARCHIVE_PAGE_SIZES}
              // Each page is a step of the history, as in the daily list.
              onPageChange={(nextPage) =>
                void setQuery({ page: nextPage > 1 ? nextPage : null }, { history: "push" })
              }
              onPageSizeChange={(nextSize) =>
                // A new size starts again from the first page.
                void setQuery(
                  { pageSize: nextSize !== ARCHIVE_PAGE_SIZE ? nextSize : null, page: null },
                  { history: "push" },
                )
              }
            />
          </>
        ) : (
          <EmptyState size="page" render={<section />} className="gap-xl">
            <EmptyStateMedia className="max-w-full">
              <EmptyIllustration variant="list" className="animate-enter" />
            </EmptyStateMedia>
            <EmptyStateContent className="flex max-w-sm flex-col items-center gap-s space-y-zero">
              <EmptyStateTitle render={<h2 />} className="text-body-l font-heavy text-balance">
                {filtered ? t("empty.filteredTitle") : t("empty.title")}
              </EmptyStateTitle>
              <EmptyStateDescription>
                {filtered ? t("empty.filteredDescription") : t("empty.description")}
              </EmptyStateDescription>
            </EmptyStateContent>
          </EmptyState>
        )}
      </div>
    </div>
  );
};

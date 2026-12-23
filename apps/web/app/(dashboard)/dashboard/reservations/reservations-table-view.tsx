"use client";

import { useRouter, useSearchParams } from "next/navigation";

import { useTable } from "@tanstack/react-table";
import { useTranslations } from "next-intl";

import { Table, TableBody, TableCell, TableHeader, TableRow, TooltipProvider } from "@louez/ui";
import type { ReservationListSettings } from "@louez/types";

import { LIST_TABLE_FRAME } from "@/components/dashboard/shared/list-toolbar";
import { resolveStoreTimezone } from "@/lib/dashboard/util.store-day";
import {
  getReservationDetailHref,
  isReservationAnalyticsSource,
} from "@/lib/product-analytics/reservation-analytics";

import type { ReservationRowActionHandlers } from "./reservation-row-actions";
import { ReservationTableCell } from "./reservation-table-cell";
import { ReservationTableHead } from "./reservation-table-head";
import { toListSort, toTableSorting } from "./reservations-list-query";
import { reservationTableColumns, reservationTableFeatures } from "./reservations-table-columns";
import type { Reservation } from "./reservations-types";
import { getTodayOperation } from "./reservations-utils";
import { useReservationListState } from "./use-reservation-list";
import { toColumnOrder, toColumnVisibility } from "./util.reservation-table-layout";

interface ReservationsTableViewProps extends ReservationRowActionHandlers {
  reservations: Reservation[];
  /** The member's columns: which show, in which order (`useReservationTableLayout`). */
  layout: ReservationListSettings;
  timezone?: string;
  /** Dashboard path the reservation detail page should send the user back to. */
  returnTo?: string | null;
  /** The "today" period: each row says whether it leaves or comes back today. */
  showTodayOperation?: boolean;
}

/**
 * The reservations as a table, on a computer. The columns are the member's
 * (`layout`); a head sorts the whole list on the server, through the URL
 * (`sort`, `sortDirection`), back to the first page. A row opens its
 * reservation.
 */
export const ReservationsTableView = ({
  reservations,
  layout,
  timezone,
  returnTo,
  showTodayOperation = false,
  ...actions
}: ReservationsTableViewProps) => {
  const t = useTranslations("dashboard.reservations");
  const storeTimezone = resolveStoreTimezone(timezone);
  const now = new Date();
  const router = useRouter();
  const searchParams = useSearchParams();
  const sourceParam = searchParams.get("source");
  const reservationSource = isReservationAnalyticsSource(sourceParam)
    ? sourceParam
    : "reservations_list";

  const [listState, setListState] = useReservationListState();
  const sorting = toTableSorting(listState);
  const table = useTable({
    features: reservationTableFeatures,
    columns: reservationTableColumns,
    data: reservations,
    getRowId: (reservation) => reservation.id,
    state: {
      sorting,
      columnVisibility: toColumnVisibility(layout),
      columnOrder: toColumnOrder(layout),
    },
    manualSorting: true,
    enableMultiSort: false,
    // The list is always in some order: a head flips it, never clears it.
    enableSortingRemoval: false,
    onSortingChange: (updater) => {
      const next = toListSort(typeof updater === "function" ? updater(sorting) : updater);
      // Another order, the list starts over.
      if (next) void setListState({ ...next, page: null });
    },
  });
  const [headers] = table.getHeaderGroups();
  const rows = table.getRowModel().rows;

  return (
    <TooltipProvider>
      <div className={LIST_TABLE_FRAME}>
        <Table>
          <TableHeader>
            <TableRow>
              {headers?.headers.map((header) => (
                <ReservationTableHead key={header.id} column={header.column} />
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={table.getVisibleLeafColumns().length}
                  className="h-24 text-center text-muted-foreground"
                >
                  {t("noReservations")}
                </TableCell>
              </TableRow>
            ) : (
              rows.map((row) => {
                const reservation = row.original;
                const href = getReservationDetailHref(reservation.id, reservationSource, returnTo);
                const todayOperation = showTodayOperation
                  ? getTodayOperation(reservation, now, storeTimezone)
                  : null;
                return (
                  <TableRow
                    key={row.id}
                    className="cursor-pointer"
                    onClick={() => router.push(href)}
                  >
                    {row.getVisibleCells().map((cell) => (
                      <ReservationTableCell
                        key={cell.id}
                        columnId={cell.column.id}
                        reservation={reservation}
                        href={href}
                        timezone={storeTimezone}
                        now={now}
                        todayOperation={todayOperation}
                        actions={actions}
                      />
                    ))}
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>
    </TooltipProvider>
  );
};

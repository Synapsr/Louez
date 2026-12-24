import {
  columnOrderingFeature,
  columnVisibilityFeature,
  createColumnHelper,
  rowSortingFeature,
  tableFeatures,
} from "@tanstack/react-table";

import { getPaymentStatus } from "./reservations-utils";
import type { Reservation } from "./reservations-types";

/** The desktop table's features: the server sorts, the member shows, hides and orders the columns. */
export const reservationTableFeatures = tableFeatures({
  rowSortingFeature,
  columnVisibilityFeature,
  columnOrderingFeature,
});

const column = createColumnHelper<typeof reservationTableFeatures, Reservation>();

/** The id of the column that holds each row's actions, last whatever the layout. */
export const RESERVATION_ACTIONS_COLUMN = "actions";

/**
 * The table's columns, by the ids the layout (`RESERVATION_LIST_COLUMNS`) and
 * the list's sorts (`RESERVATION_SORTS`) give them. The server sorts across
 * every page (`manualSorting`): an accessor only makes its column sortable,
 * names and the status first A to Z, figures, dates and payment first
 * highest. The items do not sort. The actions stay out of the layout's
 * `columnOrder`, so TanStack keeps them last.
 */
export const reservationTableColumns = column.columns([
  column.accessor((reservation) => reservation.number, { id: "number", sortDescFirst: false }),
  column.accessor(
    (reservation) =>
      reservation.customer
        ? `${reservation.customer.firstName} ${reservation.customer.lastName}`
        : "",
    { id: "customer", sortDescFirst: false },
  ),
  column.accessor((reservation) => reservation.status ?? "pending", {
    id: "status",
    sortDescFirst: false,
  }),
  column.accessor((reservation) => reservation.startDate, { id: "startDate", sortDescFirst: true }),
  column.accessor((reservation) => reservation.endDate, { id: "endDate", sortDescFirst: true }),
  column.accessor((reservation) => Number(reservation.totalAmount), {
    id: "amount",
    sortDescFirst: true,
  }),
  column.accessor((reservation) => getPaymentStatus(reservation).status ?? "", {
    id: "paymentStatus",
    sortDescFirst: true,
  }),
  column.display({ id: "items" }),
  column.display({ id: RESERVATION_ACTIONS_COLUMN, enableHiding: false }),
]);

"use client";

import type { Column } from "@tanstack/react-table";
import { useTranslations } from "next-intl";

import { TableHead } from "@louez/ui";

import { DataTableSortHead } from "@/components/dashboard/shared/data-table";

import {
  RESERVATION_ACTIONS_COLUMN,
  type reservationTableFeatures,
} from "./reservations-table-columns";
import type { Reservation } from "./reservations-types";

/**
 * A head of the reservation table: its column's name, a button that sorts
 * the list by it when the server can (`DataTableSortHead`). The actions'
 * head is named for screen readers only.
 */
export const ReservationTableHead = ({
  column,
}: {
  column: Column<typeof reservationTableFeatures, Reservation, unknown>;
}) => {
  const t = useTranslations("dashboard.reservations.table.columns");
  const tCommon = useTranslations("common");

  if (column.id === RESERVATION_ACTIONS_COLUMN) {
    return (
      <TableHead className="w-[50px]">
        <span className="sr-only">{tCommon("actions")}</span>
      </TableHead>
    );
  }

  return (
    <DataTableSortHead column={column} align={column.id === "amount" ? "end" : undefined}>
      {t(column.id)}
    </DataTableSortHead>
  );
};

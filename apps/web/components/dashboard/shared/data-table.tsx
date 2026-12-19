"use client";

import type { ReactNode } from "react";
import {
  columnGroupingFeature,
  constructSortFn,
  createGroupedRowModel,
  createSortedRowModel,
  rowExpandingFeature,
  rowSortingFeature,
  sortFn_basic,
  tableFeatures,
} from "@tanstack/react-table";

import { TableHead, TableSortHead } from "@louez/ui";
import { cn } from "@louez/utils";

/** Names as people read them: « Été » beside « ete », « Vélo 10 » after « Vélo 9 ». */
const wordsCollator = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });

const sortFn_words = constructSortFn({
  resolveDataValue: (value) => (typeof value === "string" ? value : ""),
  sort: (a: string, b: string) => wordsCollator.compare(a, b),
});

/**
 * What the back-office lists build their TanStack table with: sorting on the
 * client, by figures (`basic`) or by words (`words`, accents, case and
 * numbers read as people do). Module scope, so the table keeps its row
 * models between renders.
 */
export const sortableTableFeatures = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: { basic: sortFn_basic, words: sortFn_words },
});

/**
 * The same, with sections: a column in `state.grouping` gathers the rows
 * sharing its value under one group row (`row.subRows`). Sorting then orders
 * the rows within each section; the sections keep the order in which the
 * data first meets them (group rows hold no value of their own to sort by),
 * so the caller orders the data by section first. A section folds through
 * `state.expanded` (`row.getIsExpanded()` on its group row); with no expanded
 * row model, `getRowModel()` keeps the sections on top and the caller draws
 * the rows of the open ones.
 */
export const groupableTableFeatures = tableFeatures({
  rowSortingFeature,
  columnGroupingFeature,
  rowExpandingFeature,
  groupedRowModel: createGroupedRowModel(),
  sortedRowModel: createSortedRowModel(),
  sortFns: { basic: sortFn_basic, words: sortFn_words },
});

/** The part of a TanStack column a sortable head reads. */
interface SortableColumn {
  getCanSort: () => boolean;
  getIsSorted: () => "asc" | "desc" | false;
  getToggleSortingHandler: () => undefined | ((event: unknown) => void);
}

/**
 * A TanStack column's head: the shared `TableSortHead` when the column
 * sorts (arrow, `aria-sort`, keyboard), a plain head otherwise.
 */
export const DataTableSortHead = ({
  column,
  align,
  className,
  children,
}: {
  column: SortableColumn;
  align?: "start" | "center" | "end";
  className?: string;
  children: ReactNode;
}) => {
  if (!column.getCanSort()) {
    return (
      <TableHead
        className={cn(
          align === "end" && "text-right",
          align === "center" && "text-center",
          className,
        )}
      >
        {children}
      </TableHead>
    );
  }

  return (
    <TableSortHead
      sorted={column.getIsSorted()}
      onSort={column.getToggleSortingHandler()}
      align={align}
      className={className}
    >
      {children}
    </TableSortHead>
  );
};

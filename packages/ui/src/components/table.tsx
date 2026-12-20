"use client";

import * as React from "react";
import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react";

import { cn } from "@louez/utils";

function Table({ className, ...props }: React.ComponentProps<"table">) {
  return (
    <div data-slot="table-container" className="relative w-full overflow-x-auto">
      <table
        data-slot="table"
        className={cn("w-full caption-bottom text-body-m", className)}
        {...props}
      />
    </div>
  );
}

function TableHeader({ className, ...props }: React.ComponentProps<"thead">) {
  return (
    <thead
      data-slot="table-header"
      className={cn("bg-muted/50 [&_tr]:edge-b-s [&_tr]:hover:bg-transparent", className)}
      {...props}
    />
  );
}

function TableBody({ className, ...props }: React.ComponentProps<"tbody">) {
  return (
    <tbody
      data-slot="table-body"
      className={cn("[&_tr:last-child]:edge-none", className)}
      {...props}
    />
  );
}

function TableFooter({ className, ...props }: React.ComponentProps<"tfoot">) {
  return (
    <tfoot
      data-slot="table-footer"
      className={cn("bg-muted/50 edge-t-s font-medium [&>tr]:last:edge-b-none", className)}
      {...props}
    />
  );
}

function TableRow({ className, ...props }: React.ComponentProps<"tr">) {
  return (
    <tr
      data-slot="table-row"
      className={cn(
        "hover:bg-muted/40 data-[state=selected]:bg-muted border-border/70 edge-b-s transition-colors",
        className,
      )}
      {...props}
    />
  );
}

function TableHead({ className, ...props }: React.ComponentProps<"th">) {
  return (
    <th
      data-slot="table-head"
      className={cn(
        "h-10",
        "px-l",
        "text-left align-middle text-body-m font-medium whitespace-nowrap",
        "text-muted-foreground",
        "in-[.theme-lagon]:text-body-s [&:has([role=checkbox])]:pr-zero [&>[role=checkbox]]:translate-y-[2px]",
        className,
      )}
      {...props}
    />
  );
}

type TableSortDirection = "asc" | "desc" | false;

const ARIA_SORT = { asc: "ascending", desc: "descending" } as const;

/**
 * A column head that sorts the table: its label is a button, with an arrow
 * for the order in force and a faint double chevron while the column is not
 * sorted. Library-free: the caller says how the column is sorted and what a
 * press does (a TanStack column passes `getIsSorted()` and
 * `getToggleSortingHandler()`). `align="end"` for a figure column: the arrow
 * goes before the label, so the label keeps the figures' edge.
 */
function TableSortHead({
  sorted,
  onSort,
  align = "start",
  className,
  children,
  ...props
}: Omit<React.ComponentProps<"th">, "onClick" | "align"> & {
  sorted: TableSortDirection;
  onSort?: (event: React.MouseEvent<HTMLButtonElement>) => void;
  align?: "start" | "center" | "end";
}) {
  const Icon = sorted === "asc" ? ArrowUp : sorted === "desc" ? ArrowDown : ChevronsUpDown;

  return (
    <TableHead
      aria-sort={sorted ? ARIA_SORT[sorted] : "none"}
      className={cn(
        align === "end" && "text-right",
        align === "center" && "text-center",
        className,
      )}
      {...props}
    >
      {/* The button's own inset is taken back, so the label stays on the
          column's edge and the hover wraps it evenly. */}
      <button
        type="button"
        data-slot="table-sort-button"
        data-sorted={sorted || undefined}
        onClick={onSort}
        className={cn(
          "group/sort -mx-s inline-flex h-7 items-center gap-xs px-s corner-s",
          "outline-none transition-colors",
          "hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
          "data-sorted:text-foreground",
          align === "end" && "flex-row-reverse",
        )}
      >
        <span>{children}</span>
        <Icon
          aria-hidden="true"
          className={cn(
            "size-3.5 shrink-0",
            !sorted &&
              "opacity-50 group-hover/sort:opacity-100 group-focus-visible/sort:opacity-100",
          )}
        />
      </button>
    </TableHead>
  );
}

function TableCell({ className, ...props }: React.ComponentProps<"td">) {
  return (
    <td
      data-slot="table-cell"
      className={cn(
        "px-l py-l align-middle whitespace-nowrap tabular-nums [&:has([role=checkbox])]:pr-zero [&>[role=checkbox]]:translate-y-[2px]",
        className,
      )}
      {...props}
    />
  );
}

function TableCaption({ className, ...props }: React.ComponentProps<"caption">) {
  return (
    <caption
      data-slot="table-caption"
      className={cn("text-muted-foreground mt-xl text-body-m", className)}
      {...props}
    />
  );
}

export {
  Table,
  TableHeader,
  TableBody,
  TableFooter,
  TableHead,
  TableSortHead,
  TableRow,
  TableCell,
  TableCaption,
};
export type { TableSortDirection };

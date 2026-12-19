import type { ReactNode } from "react";

import { cn } from "@louez/utils";

/**
 * The one height of a list bar's controls: 36 px on a computer, 44 px on a
 * phone — the reservations timelines' bar (timeline-controls.tsx) uses the same.
 */
export const LIST_CONTROL = "h-11 sm:h-9";

/**
 * The one frame around a list's table (finish A): a hairline, the `Card`
 * radius (`corner-xl`, 16 px), the card ground. A table already inside a card
 * needs none.
 */
export const LIST_TABLE_FRAME = "bg-card overflow-hidden corner-xl edge-s";

/**
 * The bar above a list, read in two groups: what narrows the list on the
 * start side (search, filters, « Filtres », reset), how it shows on the end
 * side (count, sort, cards or table). The page's one filled button lives on
 * the title row, never here.
 */
export const ListToolbar = ({
  children,
  end,
  className,
}: {
  children: ReactNode;
  /** The end group: count, sort, display mode. */
  end?: ReactNode;
  className?: string;
}) => (
  <div className={cn("flex flex-wrap items-center gap-m", className)}>
    {/* Sized to its controls: when the two groups no longer fit side by side,
        the end group drops under, aligned to the end. */}
    <div className="flex min-w-0 flex-auto flex-wrap items-center gap-m">{children}</div>
    {/* On a phone the end group takes its own line, under the search. */}
    {end && <div className="ms-auto flex shrink-0 items-center gap-m max-sm:basis-full">{end}</div>}
  </div>
);

/** How many rows the list holds, quiet, at the head of the end group. */
export const ListCount = ({ children }: { children: ReactNode }) => (
  <span className="text-muted-foreground px-xs text-body-m whitespace-nowrap tabular-nums">
    {children}
  </span>
);

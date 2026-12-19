"use client";

import type { ReactNode } from "react";

import { ChevronRight } from "lucide-react";

import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@louez/ui";
import { cn } from "@louez/utils";

/**
 * A block of the new reservation's page, flat on it like the new product's
 * (no card): a line above (none for the first), its title with an action at
 * the end, then its fields.
 */
export const ReservationBlock = ({
  id,
  title,
  aside,
  first = false,
  className,
  children,
}: {
  id?: string;
  title: string;
  aside?: ReactNode;
  /** The page's first block: no line above it. */
  first?: boolean;
  className?: string;
  children: ReactNode;
}) => (
  <section
    id={id}
    className={cn("scroll-mt-8 space-y-l", first ? "" : "edge-t-s pt-xxl", className)}
  >
    <div className="flex flex-wrap items-center justify-between gap-m">
      <h2 className="text-body-l font-heavy">{title}</h2>
      {aside}
    </div>
    {children}
  </section>
);

/**
 * What fewer reservations need, folded at the foot of the page: a stone row
 * with its title (and a short summary when there is one), opening in place,
 * its description then right under the title.
 */
export const ReservationFold = ({
  id,
  title,
  description,
  summary,
  open,
  onOpenChange,
  attr,
  children,
}: {
  id?: string;
  title: string;
  /** Said after the title while folded, e.g. the partner chosen. */
  summary?: ReactNode;
  /** The title's sub-label, under it once open, as a field's description under its label. */
  description?: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** A stable hook for analytics (`data-attr`). */
  attr?: string;
  children: ReactNode;
}) => (
  <Collapsible
    id={id}
    open={open}
    onOpenChange={onOpenChange}
    className="bg-muted/60 scroll-mt-8 corner-l"
  >
    <CollapsibleTrigger
      data-attr={attr}
      className="group hover:text-foreground flex w-full items-center justify-between gap-m px-l py-l text-start text-body-m font-medium"
    >
      <span className="flex min-w-0 flex-col gap-xxs">
        <span className="truncate">
          {title}
          {summary ? <span className="text-muted-foreground font-normal"> · {summary}</span> : null}
        </span>
        {description ? (
          <span className="text-muted-foreground hidden text-body-s font-normal group-data-panel-open:block">
            {description}
          </span>
        ) : null}
      </span>
      <ChevronRight className="text-muted-foreground size-4 shrink-0 transition-transform group-data-panel-open:rotate-90" />
    </CollapsibleTrigger>
    <CollapsiblePanel>
      <div className="px-l pt-xs pb-xl">{children}</div>
    </CollapsiblePanel>
  </Collapsible>
);

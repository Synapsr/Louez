"use client";

import type { ComponentType, ReactNode } from "react";

import { Check } from "lucide-react";

import { Card, CardPanel } from "@louez/ui";
import { IconTile } from "@louez/ui/components/icon-tile";
import { cn } from "@louez/utils";

import { SetupProgressRing } from "@/components/dashboard/setup/setup-progress-ring";

/**
 * A list of things to do, read as one path: a header with a progress ring,
 * what the list is for and « 2/4 », then its rows linked by a rule. Shared by
 * « Se faire connaître » (its three steps) and « Être trouvé par les IA »
 * (what assistants need to know).
 */
export const ChecklistCard = ({
  heading,
  done,
  total,
  children,
  className,
}: {
  /** What the list is for, one line. */
  heading: ReactNode;
  done: number;
  total: number;
  children: ReactNode;
  className?: string;
}) => (
  <Card className={cn("overflow-hidden", className)}>
    <div className="flex items-center gap-l edge-b-s px-xl py-xl sm:px-xxl">
      <SetupProgressRing className="size-6" progress={total > 0 ? (done / total) * 100 : 0} />
      <div className="min-w-0 flex-1 text-body-m font-medium text-pretty">{heading}</div>
      <span className="text-muted-foreground text-body-m font-medium tabular-nums">
        {done}/{total}
      </span>
    </div>
    <CardPanel className="p-zero py-s">{children}</CardPanel>
  </Card>
);

export type ChecklistRowStatus = "todo" | "done" | "skipped";

/**
 * One row of a checklist: its tile (its icon, tinted green with a check on
 * its corner once done, muted if set aside), its title and line, and its
 * action. A rule links each tile
 * to the next.
 */
export const ChecklistRow = ({
  icon: Icon,
  status,
  title,
  description,
  action,
  isFirst,
  isLast,
  srPrefix,
}: {
  icon: ComponentType<{ className?: string }>;
  status: ChecklistRowStatus;
  title: ReactNode;
  description?: ReactNode;
  /** A button to start or fix, or a status with a way back in. */
  action?: ReactNode;
  isFirst: boolean;
  isLast: boolean;
  /** Read before the title by screen readers (« 1. »). */
  srPrefix?: string;
}) => (
  <div
    className={cn(
      "relative flex items-start gap-l",
      "px-xl py-xl",
      "sm:items-center sm:gap-xl sm:px-xxl",
    )}
  >
    {/* The path between the tiles: from this tile's centre to the next. */}
    <span
      aria-hidden
      className={cn(
        "bg-border absolute left-[calc(1rem+1.25rem-0.5px)] w-px sm:left-[calc(1.25rem+1.25rem-0.5px)]",
        isFirst ? "top-[2.125rem] sm:top-1/2" : "top-0",
        isLast ? "bottom-[calc(100%-2.125rem)] sm:bottom-1/2" : "bottom-0",
        isFirst && isLast && "hidden",
      )}
    />
    <IconTile
      size="lg"
      tone={status === "done" ? "success" : status === "skipped" ? "neutral" : "primary"}
      className={cn(
        // Opaque grounds, so the path stops at the tile: the primary wash is
        // mixed into the card rather than laid over it.
        "relative ring-4 ring-card",
        status === "skipped" && "text-muted-foreground/60",
        status === "todo" && "bg-[color-mix(in_oklab,var(--primary)_10%,var(--card))] text-primary",
      )}
    >
      {/* The icon always stays, so the row still says what it is; done adds
          a check on its corner. */}
      <Icon />
      {status === "done" && (
        <span className="bg-success ring-card absolute -right-1 -bottom-1 flex size-4 items-center justify-center corner-full text-white ring-2">
          <Check className="size-2.5" strokeWidth={3.25} />
        </span>
      )}
    </IconTile>
    {/* On a phone the action goes under the text, which keeps the full width. */}
    <div className="flex min-w-0 flex-1 flex-col gap-m sm:flex-row sm:items-center sm:gap-xl">
      <div className="min-w-0 flex-1">
        <p className={cn("font-medium", status !== "todo" && "text-muted-foreground")}>
          {srPrefix && <span className="sr-only">{srPrefix}</span>}
          {title}
        </p>
        {description && <p className="text-muted-foreground text-body-m">{description}</p>}
      </div>
      {action}
    </div>
  </div>
);

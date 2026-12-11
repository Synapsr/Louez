import type { ReactNode } from "react";

import { IconTile, type IconTileProps } from "@louez/ui/components/icon-tile";
import { cn } from "@louez/utils";

type OutcomeTone = "success" | "pending" | "info" | "destructive";

interface OutcomeHeaderProps {
  tone: OutcomeTone;
  /** A lucide icon; sized by the tile. */
  icon: ReactNode;
  title: ReactNode;
  /** One line: what happened and what comes next. */
  description?: ReactNode;
  /** Actions, at most two; the primary one first. */
  children?: ReactNode;
  className?: string;
}

const TILE_TONE: Record<OutcomeTone, IconTileProps["tone"]> = {
  success: "success",
  pending: "pending",
  info: "info",
  destructive: "error",
};

/**
 * Header of a result page (paid, request sent, payment cancelled, link
 * expired): tone tile, title, one line, actions. Same shape everywhere so
 * the five former landing pages read as one.
 */
export const OutcomeHeader = ({
  tone,
  icon,
  title,
  description,
  children,
  className,
}: OutcomeHeaderProps) => (
  <header
    className={cn("flex flex-col items-center gap-l text-center", className)}
    data-slot="outcome-header"
  >
    <IconTile size="2xl" shape="round" tone={TILE_TONE[tone]}>
      {icon}
    </IconTile>
    <h1 className="text-balance text-body-xxl font-heavy sm:text-display-xs">{title}</h1>
    {description ? (
      <p className="max-w-prose text-pretty text-body-m text-muted-foreground sm:text-body-l">
        {description}
      </p>
    ) : null}
    {children ? (
      <div
        className={cn(
          "flex w-full flex-col gap-m",
          "mt-m",
          "sm:w-auto sm:flex-row sm:justify-center",
        )}
      >
        {children}
      </div>
    ) : null}
  </header>
);

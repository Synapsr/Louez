import type { ComponentType, ReactNode } from "react";

import { IconTile, type IconTileProps } from "@louez/ui/components/icon-tile";
import { cn } from "@louez/utils";

import type { DashboardAccent } from "./dashboard-accent";

type DashboardIconTileProps = {
  accent?: DashboardAccent;
  /** `sm` for stat cards and dense rows, `md` for section headers. */
  size?: "sm" | "md";
  className?: string;
} & (
  | { icon: ComponentType<{ className?: string }>; children?: never }
  /** An image instead of the icon (a site's icon), drawn at the icon's size by the caller. */
  | { icon?: never; children: ReactNode }
);

/**
 * The dashboard accents as `IconTile` tones: the badge tones they always
 * borrowed, `failed` as the error wash, and the AI put forward like the rest.
 */
const ACCENT_TONE: Record<DashboardAccent, NonNullable<IconTileProps["tone"]>> = {
  success: "success",
  progress: "progress",
  pending: "pending",
  submitted: "submitted",
  review: "review",
  neutral: "neutral",
  primary: "primary",
  failed: "error",
  ai: "primary",
};

/** The single icon-container shape used across the dashboard: a flat `IconTile`. */
export const DashboardIconTile = ({
  icon: Icon,
  accent = "neutral",
  size = "md",
  className,
  children,
}: DashboardIconTileProps) => (
  // `flex`, as the tile always was: a block in its row, no baseline gap under
  // it where a caller sets it in a plain block.
  <IconTile size={size} tone={ACCENT_TONE[accent]} variant="soft" className={cn("flex", className)}>
    {Icon ? <Icon /> : <span className="flex">{children}</span>}
  </IconTile>
);

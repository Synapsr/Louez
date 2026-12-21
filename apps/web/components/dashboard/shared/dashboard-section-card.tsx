import type { ComponentType, ReactNode } from "react";

import { Card, CardDescription, CardHeader, CardPanel, CardTitle } from "@louez/ui";
import { cn } from "@louez/utils";

import type { DashboardAccent } from "./dashboard-accent";
import { DashboardIconTile } from "./dashboard-icon-tile";

interface DashboardSectionCardProps {
  title: string;
  description?: string;
  icon?: ComponentType<{ className?: string }>;
  accent?: DashboardAccent;
  /** Trailing header slot — a "view all" button, a status badge, … */
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  contentClassName?: string;
  /**
   * `compact` pads the card 12px all round at every width (the default takes
   * 16, then 24 on wide screens): the home's two cards, where the room goes
   * to the lists. Their rows bleed 8px into that padding and pad 8px inside,
   * so a row's text stays on the title's edge.
   */
  density?: "default" | "compact";
}

/**
 * Card shell shared by every dashboard section. Same paddings, same header
 * rhythm, same accent tile — widgets only provide their content.
 */
export const DashboardSectionCard = ({
  title,
  description,
  icon,
  accent = "neutral",
  action,
  children,
  className,
  contentClassName,
  density = "default",
}: DashboardSectionCardProps) => (
  <Card className={cn("flex min-w-0 flex-col", className)}>
    <CardHeader
      className={cn(
        "flex flex-row items-center gap-l",
        density === "default" ? "p-xl sm:p-xxl" : "p-l",
        // After the padding above, so the merge keeps it; the last one beats
        // the 16px `CardHeader` keeps above a panel.
        "pb-l sm:pb-l in-[[data-slot=card]:has(>[data-slot=card-panel])]:pb-l",
      )}
    >
      {/* A section's icon names it, it does not rank it: stone, colour being
          kept for what is chosen. Only an alarm (failed) keeps its red. */}
      {icon && (
        <DashboardIconTile icon={icon} accent={accent === "failed" ? "failed" : "neutral"} />
      )}
      {/* Never narrower than its longest word (no « Aujo… » on a phone): the
          action gives way and wraps instead. */}
      <div className="flex-1">
        {/* Wraps rather than truncates: section titles get long once translated. */}
        <CardTitle className="line-clamp-2 text-body-l">{title}</CardTitle>
        {description && (
          <CardDescription className="mt-xxs line-clamp-2 sm:line-clamp-1">
            {description}
          </CardDescription>
        )}
      </div>
      {action && <div className="flex flex-wrap items-center justify-end gap-m">{action}</div>}
    </CardHeader>
    <CardPanel
      className={cn(
        "flex-1",
        density === "default" ? "p-xl pt-zero sm:p-xxl sm:pt-zero" : "p-l pt-zero",
        contentClassName,
      )}
    >
      {children}
    </CardPanel>
  </Card>
);

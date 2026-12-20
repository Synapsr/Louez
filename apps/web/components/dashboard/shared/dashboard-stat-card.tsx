import type { ComponentType, ReactNode } from "react";

import Link from "next/link";

import { Badge, Card, CardPanel } from "@louez/ui";
import {
  Stat,
  StatAside,
  StatDescription,
  StatHeader,
  StatLabel,
  StatMeta,
  StatValue,
} from "@louez/ui/components/stat";
import { cn } from "@louez/utils";

import type { DashboardAccent } from "./dashboard-accent";
import { DashboardIconTile } from "./dashboard-icon-tile";
import { DashboardTrendBadge } from "./dashboard-trend-badge";

interface DashboardStatCardProps {
  title: string;
  value: ReactNode;
  /** The tile beside the title; left out, the title has the row to itself. */
  icon?: ComponentType<{ className?: string }>;
  accent?: DashboardAccent;
  subtitle?: string;
  /** Short qualifier rendered as a badge next to the value. */
  badge?: string;
  /** Growth in percent — `null`/`undefined` hides the trend badge. */
  trend?: number | null;
  href?: string;
  /** Colours the value only (a figure that is good or bad news). */
  tone?: "default" | "success" | "warning" | "error" | "info";
  /** `compact`: a step smaller value and tighter rhythm, for dense grids. */
  density?: "default" | "compact";
}

/** Uniform KPI tile of the dashboard: a `Card` holding a `Stat`. */
export const DashboardStatCard = ({
  title,
  value,
  icon,
  accent = "neutral",
  subtitle,
  badge,
  trend,
  href,
  tone = "default",
  density = "default",
}: DashboardStatCardProps) => {
  const card = (
    <Card
      className={cn(
        "h-full transition-colors",
        href && "group-hover:border-foreground/15 group-hover:bg-muted/50",
      )}
    >
      {/* Tighter on phones so a two-word title ("Taux de conversion") stays on one line in a half-width tile. */}
      <CardPanel className="h-full p-l sm:p-xl">
        <Stat density={density} tone={tone} className="h-full">
          <StatHeader>
            <StatLabel>{title}</StatLabel>
            {icon && (
              <StatAside className="flex">
                <DashboardIconTile icon={icon} accent={accent} size="sm" />
              </StatAside>
            )}
          </StatHeader>
          <div className="space-y-xs">
            <StatMeta>
              <StatValue>{value}</StatValue>
              {badge && <Badge variant="pending">{badge}</Badge>}
              <DashboardTrendBadge trend={trend} />
            </StatMeta>
            {subtitle && <StatDescription>{subtitle}</StatDescription>}
          </div>
        </Stat>
      </CardPanel>
    </Card>
  );

  if (!href) {
    return card;
  }

  return (
    <Link
      href={href}
      className="group focus-visible:ring-ring block h-full corner-xl focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
    >
      {card}
    </Link>
  );
};

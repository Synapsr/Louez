import { useFormatter } from "next-intl";

import { Badge } from "@louez/ui";
import { TrendingDownSolidIcon, TrendingUpSolidIcon } from "@louez/ui/icons";
import { cn } from "@louez/utils";

interface DashboardTrendBadgeProps {
  /** Growth in percent — `null`/`undefined` renders nothing. */
  trend?: number | null;
  className?: string;
}

/**
 * Signed growth pill of the dashboard. Lives on its own so the KPI tiles and
 * the analytics heroes share one shape instead of drifting apart.
 *
 * The figure goes through the active locale's percent format ("+92,3 %" in
 * French, "+92.3%" in English): whole percentages stay whole, anything else
 * keeps a single decimal.
 */
export const DashboardTrendBadge = ({ trend, className }: DashboardTrendBadgeProps) => {
  const format = useFormatter();

  if (trend === null || trend === undefined) {
    return null;
  }

  return (
    <Badge
      variant={trend > 0 ? "success" : trend < 0 ? "failed" : "expired"}
      className={cn("gap-0.5 tabular-nums", className)}
    >
      {trend > 0 ? <TrendingUpSolidIcon /> : trend < 0 ? <TrendingDownSolidIcon /> : null}
      {format.number(trend / 100, {
        style: "percent",
        maximumFractionDigits: 1,
        signDisplay: "exceptZero",
      })}
    </Badge>
  );
};

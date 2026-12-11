import type { ReactNode } from "react";

import { Stat, StatDescription, StatLabel, StatMeta, StatValue } from "@louez/ui/components/stat";

import { DashboardTrendBadge } from "@/components/dashboard/shared/dashboard-trend-badge";

export const StatStripItem = ({
  label,
  value,
  subtitle,
  trend,
}: {
  label: string;
  value: ReactNode;
  subtitle: string;
  trend?: number | null;
}) => {
  return (
    // Same type scale as the dashboard's KPI tiles (`DashboardStatCard`), so
    // the value keeps the default density; the strip's cell is its own surface.
    <Stat className="gap-s p-xl sm:p-xxl">
      <StatLabel>{label}</StatLabel>
      <StatMeta>
        <StatValue>{value}</StatValue>
        <DashboardTrendBadge trend={trend} />
      </StatMeta>
      <StatDescription>{subtitle}</StatDescription>
    </Stat>
  );
};

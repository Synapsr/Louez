import type { ComponentType, ReactNode } from "react";

import { DashboardIconTile } from "@/components/dashboard/shared/dashboard-icon-tile";
import { DashboardListRow } from "@/components/dashboard/shared/dashboard-list-row";

/**
 * A channel the guide points to without a step of its own (reeent, the
 * website widget). A brand shows its own mark (`leading`), the rest an icon.
 */
export const VisibilityChannelRow = ({
  href,
  icon,
  leading,
  title,
  description,
}: {
  href: string;
  title: string;
  description: string;
} & (
  | { icon: ComponentType<{ className?: string }>; leading?: never }
  | { leading: ReactNode; icon?: never }
)) => (
  <DashboardListRow
    href={href}
    leading={leading ?? (icon && <DashboardIconTile icon={icon} accent="neutral" />)}
    title={<span className="truncate font-medium">{title}</span>}
    subtitle={<span className="truncate">{description}</span>}
  />
);

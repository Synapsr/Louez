import type { ComponentType, ReactNode } from "react";

import {
  EmptyState,
  EmptyStateActions,
  EmptyStateContent,
  EmptyStateDescription,
  EmptyStateMedia,
  EmptyStateTitle,
} from "@louez/ui/components/empty-state";
import { IconTile } from "@louez/ui/components/icon-tile";

interface DashboardEmptyStateProps {
  icon: ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  title?: string;
  description: string;
  className?: string;
  action?: ReactNode;
}

/**
 * Uniform empty state for every dashboard section: the white key of the
 * page's empty states (`EmptyKey`), one size down (48px, its icon 20px) for a
 * section, the icon in ink.
 */
export const DashboardEmptyState = ({
  icon: Icon,
  title,
  description,
  className,
  action,
}: DashboardEmptyStateProps) => (
  <EmptyState className={className}>
    <EmptyStateMedia>
      {/* The dialogs' 1.75 stroke, kept at this size too. */}
      <IconTile variant="key" size="xl" className="[&_svg]:stroke-[1.75]">
        <Icon aria-hidden />
      </IconTile>
    </EmptyStateMedia>
    <EmptyStateContent>
      {title && <EmptyStateTitle>{title}</EmptyStateTitle>}
      <EmptyStateDescription>{description}</EmptyStateDescription>
    </EmptyStateContent>
    {action && <EmptyStateActions>{action}</EmptyStateActions>}
  </EmptyState>
);

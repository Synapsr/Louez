import type { ReactNode } from "react";

import {
  EmptyState,
  EmptyStateActions,
  EmptyStateContent,
  EmptyStateDescription,
  EmptyStateMedia,
  EmptyStateTitle,
} from "@louez/ui/components/empty-state";

/**
 * A part of the billing pages with nothing in it yet, as the design system draws an
 * empty state (« États vides », docs/design/DA.md), kept compact for a section: its
 * drawing (billing-illustrations.tsx) or icon, what will come and why, and the action
 * that fills it when there is one.
 */
export const BillingEmpty = ({
  media,
  title,
  description,
  action,
}: {
  media: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
}) => (
  <EmptyState className="gap-m py-xl">
    <EmptyStateMedia>{media}</EmptyStateMedia>
    <EmptyStateContent className="max-w-md">
      <EmptyStateTitle>{title}</EmptyStateTitle>
      {description && (
        <EmptyStateDescription className="text-body-s">{description}</EmptyStateDescription>
      )}
    </EmptyStateContent>
    {action && <EmptyStateActions>{action}</EmptyStateActions>}
  </EmptyState>
);

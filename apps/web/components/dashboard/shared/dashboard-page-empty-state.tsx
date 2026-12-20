import type { ComponentProps, ReactNode } from "react";

import {
  EmptyState,
  EmptyStateActions,
  EmptyStateContent,
  EmptyStateDescription,
  EmptyStateMedia,
  EmptyStateTitle,
} from "@louez/ui/components/empty-state";
import { cn } from "@louez/utils";

import { GlassIllustration } from "./glass-illustration";

interface DashboardPageEmptyStateProps {
  illustration: Pick<ComponentProps<typeof GlassIllustration>, "main" | "companions">;
  title: string;
  description: string;
  /** The main action first, then at most one secondary one. */
  actions?: ReactNode;
  /** A one-line hint under the actions, e.g. a shortcut the empty page hides. */
  tip?: ReactNode;
  className?: string;
}

/**
 * Empty state of a whole page (no reservations, no products, no customers):
 * a Lagon glass illustration (the small size: the list, not the picture, is
 * the page), what the page will hold, and the way to fill it.
 * Sections inside a page keep the smaller `DashboardEmptyState`.
 */
export const DashboardPageEmptyState = ({
  illustration,
  title,
  description,
  actions,
  tip,
  className,
}: DashboardPageEmptyStateProps) => (
  <EmptyState
    size="page"
    render={<section />}
    className={cn(
      "gap-[calc(var(--space-xxl)*1.25)] sm:py-[calc(var(--space-xxl)*8/3)]",
      className,
    )}
  >
    <EmptyStateMedia>
      <GlassIllustration {...illustration} size="sm" />
    </EmptyStateMedia>
    <EmptyStateContent className="animate-enter flex max-w-md flex-col items-center gap-m space-y-zero [animation-delay:80ms]">
      <EmptyStateTitle
        render={<h2 />}
        className="text-body-xl font-heavy text-balance sm:text-body-xxl"
      >
        {title}
      </EmptyStateTitle>
      <EmptyStateDescription className="sm:text-body-l">{description}</EmptyStateDescription>
    </EmptyStateContent>
    {actions && (
      <EmptyStateActions className="animate-enter [animation-delay:120ms]">
        {actions}
      </EmptyStateActions>
    )}
    {tip && (
      <div
        className={cn(
          "w-full max-w-lg [animation-delay:160ms]",
          "corner-xl px-xl py-l",
          "text-left text-body-m",
          "animate-enter bg-muted text-muted-foreground shadow-card",
        )}
      >
        {tip}
      </div>
    )}
  </EmptyState>
);

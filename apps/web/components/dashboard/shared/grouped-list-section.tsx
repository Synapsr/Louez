"use client";

import { type ComponentType, type ReactNode, useId } from "react";

import { cn } from "@louez/utils";

/**
 * A group of an iOS-style settings list, as the settings show it below
 * 1024 px and the Menu page shows the dashboard: an optional heading, then the
 * rows in one white card, hairlines between them. The rows are
 * `GroupedListRow`s.
 */
export const GroupedListSection = ({
  title,
  icon: Icon,
  label,
  children,
  className,
}: {
  /** The heading over the card; a group that needs none still has a name for screen readers (`label`). */
  title?: ReactNode;
  /** A line icon before the heading. */
  icon?: ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  /** The group's accessible name when it shows no heading. */
  label?: string;
  children: ReactNode;
  className?: string;
}) => {
  const headingId = useId();

  return (
    <section
      aria-labelledby={title ? headingId : undefined}
      aria-label={title ? undefined : label}
      className={className}
    >
      {title && (
        <h2
          id={headingId}
          className={cn(
            "flex items-center gap-m",
            "mb-m px-xs",
            "text-body-m font-medium",
            "text-foreground",
          )}
        >
          {Icon && <Icon aria-hidden className="text-muted-foreground size-4.5 shrink-0" />}
          {title}
        </h2>
      )}
      <ul className="bg-card divide-border/70 overflow-hidden corner-xl edge-s divide-y">
        {children}
      </ul>
    </section>
  );
};

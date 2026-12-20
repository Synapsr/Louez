"use client";

import type { ReactNode } from "react";

import type { EmptyIllustrationVariant } from "@louez/ui/components/empty-illustration";

import { HomeEmptyState } from "@/components/dashboard/home/home-empty-state";

/**
 * The analytics pages' empty state, the design system's one: the line
 * drawing of what will fill the space, a title, one line, at most one quiet
 * action.
 */
export const AnalyticsEmpty = ({
  illustration = "chart",
  title,
  description,
  action,
}: {
  illustration?: EmptyIllustrationVariant;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
}) => (
  <div className="flex min-h-64 sm:min-h-72">
    <HomeEmptyState
      illustration={illustration}
      title={title}
      description={description}
      action={action}
    />
  </div>
);

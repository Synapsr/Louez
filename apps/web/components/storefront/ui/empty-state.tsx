import type { ReactNode } from "react";

import {
  EmptyState as EmptyStateRoot,
  EmptyStateActions,
  EmptyStateContent,
  EmptyStateDescription,
  EmptyStateMedia,
  EmptyStateTitle,
} from "@louez/ui/components/empty-state";
import { IconTile } from "@louez/ui/components/icon-tile";
import { cn } from "@louez/utils";

type EmptyStateTone = "plain" | "card";

interface EmptyStateProps {
  /** A lucide icon; sized by the tile. */
  icon?: ReactNode;
  title: ReactNode;
  /** One line. */
  description?: ReactNode;
  /** The one action that gets the visitor out of the dead end. */
  action?: ReactNode;
  /** `card` draws a dashed well for an empty list inside a page. */
  tone?: EmptyStateTone;
  className?: string;
}

/**
 * Empty catalogue, empty cart, no reservations: icon, title, one line and
 * one way forward. Never an empty state without an action. Built on the
 * shared `EmptyState` (page size) with a round `IconTile`.
 */
export const EmptyState = ({
  icon,
  title,
  description,
  action,
  tone = "plain",
  className,
}: EmptyStateProps) => (
  <EmptyStateRoot
    size="page"
    className={cn(tone === "card" && "corner-xl edge-s border-dashed bg-muted", className)}
  >
    {icon ? (
      <EmptyStateMedia>
        <IconTile size="xl" shape="round" tone="muted">
          {icon}
        </IconTile>
      </EmptyStateMedia>
    ) : null}
    <EmptyStateContent>
      <EmptyStateTitle render={<h3 />} className="text-body-l font-heavy">
        {title}
      </EmptyStateTitle>
      {description ? (
        <EmptyStateDescription className="mx-auto max-w-sm text-pretty">
          {description}
        </EmptyStateDescription>
      ) : null}
    </EmptyStateContent>
    {action ? <EmptyStateActions>{action}</EmptyStateActions> : null}
  </EmptyStateRoot>
);

import type { ComponentType } from "react";

import { DialogIcon } from "@louez/ui";
import { cn } from "@louez/utils";

interface DashboardEmptyStateProps {
  icon: ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  title?: string;
  description: string;
  className?: string;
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
}: DashboardEmptyStateProps) => (
  <div
    className={cn(
      "flex flex-col items-center justify-center gap-3 px-4 py-8 text-center",
      className,
    )}
  >
    <DialogIcon className="mb-0 size-12 rounded-[14px] in-[.theme-lagon]:rounded-[14px] [&_svg]:size-5">
      <Icon aria-hidden />
    </DialogIcon>
    <div className="space-y-1">
      {title && <p className="font-medium">{title}</p>}
      <p className="text-muted-foreground text-sm text-balance">{description}</p>
    </div>
  </div>
);

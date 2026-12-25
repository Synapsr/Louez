import type { ReactNode } from "react";

import { cn } from "@louez/utils";

interface PaymentTotalRowProps {
  label: ReactNode;
  /** The figure, already written. */
  value: ReactNode;
  tone?: "success" | "warning" | "muted";
  strong?: boolean;
  /** One action after the figure; its room stays without one, so the figures align. */
  action?: ReactNode;
}

/** One figure of the payments panel's totals: the label at the start, the amount at the end. */
export const PaymentTotalRow = ({
  label,
  value,
  tone,
  strong = false,
  action,
}: PaymentTotalRowProps) => (
  <div className="flex min-h-7 items-center gap-m text-body-m">
    <span className={cn("min-w-0 flex-1", strong ? "font-medium" : "text-muted-foreground")}>
      {label}
    </span>
    <span
      className={cn(
        "shrink-0 tabular-nums",
        strong && "font-heavy",
        tone === "success" && "text-success",
        tone === "warning" && "text-warning",
        tone === "muted" && "text-muted-foreground",
      )}
    >
      {value}
    </span>
    {action ?? <span aria-hidden className="w-7 shrink-0 pointer-coarse:w-11" />}
  </div>
);

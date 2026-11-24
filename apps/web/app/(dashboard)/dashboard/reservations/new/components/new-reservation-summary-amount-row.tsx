import type { ReactNode } from "react";

import { cn } from "@louez/utils";

/**
 * The slot every amount row keeps at its end, for its action (remove, edit)
 * or for nothing: the figures of the summary then fall in one column.
 */
export const AmountActionSlot = ({ children }: { children?: ReactNode }) => (
  <span className="flex w-11 shrink-0 justify-end sm:w-7">{children}</span>
);

/**
 * One line of the summary's amounts: its label on the left, the figure on the
 * right, then the action slot. A saving reads green; a figure only there for
 * reference reads muted.
 */
export const AmountRow = ({
  label,
  children,
  tone,
  muted = false,
  strong = false,
  action,
}: {
  label: ReactNode;
  children: ReactNode;
  tone?: "saving";
  muted?: boolean;
  /** A line that closes a block (the subtotal): its label and figure in bold. */
  strong?: boolean;
  action?: ReactNode;
}) => (
  <div
    className={cn(
      // One height for every row, with or without its action: an even beat.
      "flex min-h-7 items-center gap-2",
      tone === "saving" && "text-green-600 dark:text-green-500",
    )}
  >
    <span
      className={cn(
        "min-w-0 flex-1",
        strong ? "text-foreground font-semibold" : tone !== "saving" && "text-muted-foreground",
      )}
    >
      {label}
    </span>
    <span
      className={cn(
        "tabular-nums",
        muted && "text-muted-foreground",
        strong && "text-foreground font-semibold",
      )}
    >
      {children}
    </span>
    <AmountActionSlot>{action}</AmountActionSlot>
  </div>
);

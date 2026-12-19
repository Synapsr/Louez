import { cn } from "@louez/utils";

/** A box to tick on paper once its thing is ready: a line, or one of its units. */
export const PreparationSheetTickBox = ({ className }: { className?: string }) => (
  <span aria-hidden="true" className={cn("block shrink-0 corner-xs edge-m", className)} />
);

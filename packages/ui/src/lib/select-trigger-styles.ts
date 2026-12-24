import { cn } from "@louez/utils";

/** The closed field of a select, shared with the combobox that searches inside its list. */
export const SELECT_TRIGGER = cn(
  "group/select-trigger relative inline-flex min-h-9 w-full min-w-36 items-center justify-center gap-m",
  "corner-m edge-s px-[calc(var(--spacing)*3_-_1px)]",
  "text-left text-body-l",
  "border-input bg-background text-foreground ring-ring/24 transition-shadow outline-none select-none",
  "focus-visible:border-ring",
  "aria-invalid:border-destructive/36",
  "focus-visible:aria-invalid:border-destructive/64 focus-visible:aria-invalid:ring-destructive/16",
  "dark:bg-input/32 dark:aria-invalid:ring-destructive/24",
  "not-dark:bg-clip-padding",
  "before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-lg)-1px)]",
  "not-data-disabled:not-focus-visible:not-aria-invalid:not-data-pressed:before:shadow-[0_1px_--theme(--color-black/4%)]",
  "focus-visible:ring-[3px]",
  "data-disabled:pointer-events-none data-disabled:opacity-64",
  "sm:text-body-m",
  "dark:not-data-disabled:not-focus-visible:not-aria-invalid:not-data-pressed:before:shadow-[0_-1px_--theme(--color-white/6%)]",
  "pointer-coarse:after:absolute pointer-coarse:after:size-full pointer-coarse:after:min-h-11",
  "[&_svg]:pointer-events-none [&_svg]:shrink-0",
  "[&_svg:not([class*='opacity-'])]:opacity-80 [&_svg:not([class*='size-'])]:size-4.5",
  "sm:[&_svg:not([class*='size-'])]:size-4",
  "[[data-disabled],:focus-visible,[aria-invalid],[data-pressed]]:shadow-none",
  // Back office: no top-edge highlight (it is chained, so hide the layer).
  "in-[.theme-lagon]:before:hidden",
);

export const SELECT_TRIGGER_ICON =
  "-me-xs size-4.5 text-muted-foreground transition-colors group-hover/select-trigger:text-foreground sm:size-4";

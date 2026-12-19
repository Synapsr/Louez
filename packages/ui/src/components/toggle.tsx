"use client";

import { Toggle as TogglePrimitive } from "@base-ui/react/toggle";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@louez/utils";

const toggleVariants = cva(
  "[&_svg]:-mx-xxs relative inline-flex shrink-0 cursor-pointer select-none items-center justify-center gap-m whitespace-nowrap corner-m edge-s font-medium text-body-l text-foreground outline-none transition-shadow before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-lg)-1px)] pointer-coarse:after:absolute pointer-coarse:after:size-full pointer-coarse:after:min-h-11 pointer-coarse:after:min-w-11 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-64 data-pressed:bg-input/64 data-pressed:text-foreground sm:text-body-m [&_svg:not([class*='opacity-'])]:opacity-80 [&_svg:not([class*='size-'])]:size-4.5 sm:[&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    defaultVariants: {
      size: "default",
      variant: "default",
    },
    variants: {
      size: {
        default: "h-9 min-w-9 px-[calc(var(--spacing)*2_-_1px)] sm:h-8 sm:min-w-8",
        lg: "h-10 min-w-10 px-[calc(var(--spacing)*2.5_-_1px)] sm:h-9 sm:min-w-9",
        sm: "h-8 min-w-8 px-[calc(var(--spacing)*1.5_-_1px)] sm:h-7 sm:min-w-7",
      },
      variant: {
        default: "border-transparent",
        outline:
          "border-input bg-background not-dark:bg-clip-padding shadow-none not-disabled:not-active:not-data-pressed:before:shadow-[0_1px_--theme(--color-black/4%)] dark:bg-input/32 dark:data-pressed:bg-input dark:hover:bg-input/64 dark:not-disabled:not-active:not-data-pressed:before:shadow-[0_-1px_--theme(--color-white/6%)] dark:not-disabled:not-data-pressed:before:shadow-[0_-1px_--theme(--color-white/2%)] [:disabled,:active,[data-pressed]]:shadow-none in-[.theme-lagon]:before:hidden",
        // A segment of a segmented group (ToggleGroup variant="segmented"):
        // bare at rest, the pressed one a card on its hairline. `corner-s`
        // nests inside the group's `corner-m` well; Lagon rounds both to a
        // pill (globals.css, « Formes »).
        segmented:
          "corner-s border-transparent bg-transparent text-muted-foreground shadow-none before:hidden hover:bg-transparent hover:text-foreground data-pressed:bg-card data-pressed:text-foreground data-pressed:shadow-hairline",
      },
    },
  },
);

function Toggle({
  className,
  variant,
  size,
  ...props
}: TogglePrimitive.Props & VariantProps<typeof toggleVariants>) {
  return (
    <TogglePrimitive
      className={cn(toggleVariants({ className, size, variant }))}
      data-slot="toggle"
      {...props}
    />
  );
}

export { Toggle, toggleVariants };

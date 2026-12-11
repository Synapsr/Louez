"use client";

import { useControlsDisabled } from "./disabled-controls-provider";

import { Radio as RadioPrimitive } from "@base-ui/react/radio";
import { RadioGroup as RadioGroupPrimitive } from "@base-ui/react/radio-group";

import { cn } from "@louez/utils";

function RadioGroup({ className, ...props }: RadioGroupPrimitive.Props) {
  const controlsDisabled = useControlsDisabled();
  return (
    <RadioGroupPrimitive
      className={cn("flex flex-col gap-l", className)}
      data-slot="radio-group"
      {...props}
      disabled={controlsDisabled || props.disabled}
    />
  );
}

function Radio({ className, ...props }: RadioPrimitive.Root.Props) {
  return (
    <RadioPrimitive.Root
      className={cn(
        "relative inline-flex size-4.5 shrink-0 items-center justify-center",
        "corner-full edge-s",
        "border-control bg-background shadow-none outline-none transition-shadow",
        "not-dark:bg-clip-padding",
        "before:pointer-events-none before:absolute before:inset-0 before:corner-full",
        "not-data-disabled:not-data-checked:not-aria-invalid:before:shadow-[0_1px_--theme(--color-black/4%)]",
        "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background",
        "aria-invalid:border-destructive/36",
        "focus-visible:aria-invalid:border-destructive/64 focus-visible:aria-invalid:ring-destructive/48",
        "data-disabled:opacity-64",
        "sm:size-4",
        "dark:not-data-checked:bg-input/32 dark:aria-invalid:ring-destructive/24 dark:not-data-disabled:not-data-checked:not-aria-invalid:before:shadow-[0_-1px_--theme(--color-white/6%)]",
        "[[data-disabled],[data-checked],[aria-invalid]]:shadow-none",
        // Back office: no top-edge highlight (it is chained, so hide the layer).
        "in-[.theme-lagon]:before:hidden",
        className,
      )}
      data-slot="radio"
      {...props}
    >
      <RadioPrimitive.Indicator
        className={cn(
          "-inset-px absolute flex size-4.5 items-center justify-center",
          "corner-full",
          "before:size-2 before:corner-full before:bg-primary-foreground",
          "data-unchecked:hidden",
          "data-checked:bg-primary",
          "sm:size-4 sm:before:size-1.5",
        )}
        data-slot="radio-indicator"
      />
    </RadioPrimitive.Root>
  );
}

export { RadioGroup, Radio, Radio as RadioGroupItem };

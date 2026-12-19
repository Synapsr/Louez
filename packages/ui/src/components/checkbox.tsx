"use client";

import { useControlsDisabled } from "./disabled-controls-provider";

import { Checkbox as CheckboxPrimitive } from "@base-ui/react/checkbox";

import { cn } from "@louez/utils";

function Checkbox({ className, ...props }: CheckboxPrimitive.Root.Props) {
  const controlsDisabled = useControlsDisabled();
  return (
    <CheckboxPrimitive.Root
      className={cn(
        "relative inline-flex size-4.5 shrink-0 items-center justify-center",
        "corner-s edge-s",
        "border-control bg-background shadow-none outline-none ring-ring transition-shadow",
        "not-dark:bg-clip-padding",
        "before:pointer-events-none before:absolute before:inset-0 before:corner-xs",
        "in-[.theme-lagon]:before:corner-s",
        "not-data-disabled:not-data-checked:not-aria-invalid:before:shadow-[0_1px_--theme(--color-black/4%)]",
        "focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-offset-background",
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
      data-slot="checkbox"
      {...props}
      disabled={controlsDisabled || props.disabled}
    >
      <CheckboxPrimitive.Indicator
        className={cn(
          "-inset-px absolute flex items-center justify-center",
          "corner-s",
          "text-primary-foreground",
          "in-[.theme-lagon]:corner-s data-unchecked:hidden data-checked:bg-primary data-indeterminate:text-foreground",
        )}
        data-slot="checkbox-indicator"
        render={(props, state) => (
          <span {...props}>
            {state.indeterminate ? (
              <svg
                className="size-3.5 sm:size-3"
                fill="none"
                height="24"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="3"
                viewBox="0 0 24 24"
                width="24"
                xmlns="http://www.w3.org/2000/svg"
              >
                <path d="M5.252 12h13.496" />
              </svg>
            ) : (
              <svg
                className="size-3.5 sm:size-3"
                fill="none"
                height="24"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="3"
                viewBox="0 0 24 24"
                width="24"
                xmlns="http://www.w3.org/2000/svg"
              >
                <path d="M5.252 12.7 10.2 18.63 18.748 5.37" />
              </svg>
            )}
          </span>
        )}
      />
    </CheckboxPrimitive.Root>
  );
}

export { Checkbox };

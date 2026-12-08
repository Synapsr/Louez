"use client";

import type { Toggle as TogglePrimitive } from "@base-ui/react/toggle";
import { ToggleGroup as ToggleGroupPrimitive } from "@base-ui/react/toggle-group";
import type { VariantProps } from "class-variance-authority";
import * as React from "react";

import { cn } from "@louez/utils";
import { Separator } from "./separator";
import {
  Toggle as ToggleComponent,
  type toggleVariants,
} from "./toggle";

/**
 * Back office: a toggle group is a segmented control — a stone well, the
 * pressed item a white pill on its hairline. A wrapping group (`flex-wrap`)
 * is a set of tiles that dresses its own items, so it keeps its look.
 */
const SEGMENTED_WELL =
  "in-[.theme-lagon]:not-[.flex-wrap]:gap-0.5 in-[.theme-lagon]:not-[.flex-wrap]:bg-well in-[.theme-lagon]:not-[.flex-wrap]:p-0.5";
const SEGMENTED_ITEM =
  "in-[.theme-lagon_[data-slot=toggle-group]:not(.flex-wrap)]:border-transparent in-[.theme-lagon_[data-slot=toggle-group]:not(.flex-wrap)]:bg-transparent in-[.theme-lagon_[data-slot=toggle-group]:not(.flex-wrap)]:shadow-none in-[.theme-lagon_[data-slot=toggle-group]:not(.flex-wrap)]:before:hidden in-[.theme-lagon_[data-slot=toggle-group]:not(.flex-wrap)]:text-muted-foreground in-[.theme-lagon_[data-slot=toggle-group]:not(.flex-wrap)]:hover:bg-transparent in-[.theme-lagon_[data-slot=toggle-group]:not(.flex-wrap)]:hover:text-foreground in-[.theme-lagon_[data-slot=toggle-group]:not(.flex-wrap)]:data-pressed:bg-card in-[.theme-lagon_[data-slot=toggle-group]:not(.flex-wrap)]:data-pressed:text-foreground in-[.theme-lagon_[data-slot=toggle-group]:not(.flex-wrap)]:data-pressed:shadow-hairline dark:in-[.theme-lagon_[data-slot=toggle-group]:not(.flex-wrap)]:bg-transparent dark:in-[.theme-lagon_[data-slot=toggle-group]:not(.flex-wrap)]:hover:bg-transparent dark:in-[.theme-lagon_[data-slot=toggle-group]:not(.flex-wrap)]:data-pressed:bg-card";

const ToggleGroupContext = React.createContext<
  VariantProps<typeof toggleVariants>
>({
  size: "default",
  variant: "default",
});

function ToggleGroup({
  className,
  variant = "default",
  size = "default",
  orientation = "horizontal",
  children,
  ...props
}: ToggleGroupPrimitive.Props & VariantProps<typeof toggleVariants>) {
  return (
    <ToggleGroupPrimitive
      className={cn(
        "flex w-fit *:focus-visible:z-10 dark:*:[[data-slot=separator]:has(+[data-slot=toggle]:hover)]:before:bg-input/64 dark:*:[[data-slot=separator]:has(+[data-slot=toggle][data-pressed])]:before:bg-input dark:*:[[data-slot=toggle]:hover+[data-slot=separator]]:before:bg-input/64 dark:*:[[data-slot=toggle][data-pressed]+[data-slot=separator]]:before:bg-input",
        orientation === "horizontal"
          ? "*:pointer-coarse:after:min-w-auto"
          : "*:pointer-coarse:after:min-h-auto",
        variant === "default"
          ? "gap-0.5"
          : orientation === "horizontal"
            ? "*:not-first:not-data-[slot=separator]:before:-start-[0.5px] *:not-last:not-data-[slot=separator]:before:-end-[0.5px] *:not-first:rounded-s-none *:not-last:rounded-e-none *:not-first:border-s-0 *:not-last:border-e-0 *:not-first:before:rounded-s-none *:not-last:before:rounded-e-none"
            : "*:not-first:not-data-[slot=separator]:before:-top-[0.5px] *:not-last:not-data-[slot=separator]:before:-bottom-[0.5px] flex-col *:not-first:rounded-t-none *:not-last:rounded-b-none *:not-first:border-t-0 *:not-last:border-b-0 *:not-first:before:rounded-t-none *:not-last:before:rounded-b-none *:data-[slot=toggle]:not-last:before:hidden dark:*:last:before:hidden dark:*:first:before:block",
        SEGMENTED_WELL,
        className,
      )}
      data-size={size}
      data-slot="toggle-group"
      data-variant={variant}
      orientation={orientation}
      {...props}
    >
      <ToggleGroupContext.Provider value={{ size, variant }}>
        {children}
      </ToggleGroupContext.Provider>
    </ToggleGroupPrimitive>
  );
}

function Toggle({
  className,
  children,
  variant,
  size,
  ...props
}: TogglePrimitive.Props & VariantProps<typeof toggleVariants>) {
  const context = React.useContext(ToggleGroupContext);

  const resolvedVariant = context.variant || variant;
  const resolvedSize = context.size || size;

  return (
    <ToggleComponent
      className={cn(SEGMENTED_ITEM, className)}
      data-size={resolvedSize}
      data-variant={resolvedVariant}
      size={resolvedSize}
      variant={resolvedVariant}
      {...props}
    >
      {children}
    </ToggleComponent>
  );
}

function ToggleGroupSeparator({
  className,
  orientation = "vertical",
  ...props
}: {
  className?: string;
} & React.ComponentProps<typeof Separator>) {
  return (
    <Separator
      className={cn(
        "pointer-events-none relative bg-input before:absolute before:inset-0 dark:before:bg-input/32",
        className,
      )}
      orientation={orientation}
      {...props}
    />
  );
}

export { ToggleGroup, Toggle, Toggle as ToggleGroupItem, ToggleGroupSeparator };

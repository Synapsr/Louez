"use client";

import { useControlsDisabled } from "./disabled-controls-provider";

import { Select as SelectPrimitive } from "@base-ui/react/select";
import { ChevronDownIcon, ChevronUpIcon, ChevronsUpDownIcon } from "lucide-react";

import {
  POPUP_GROUP_LABEL,
  POPUP_INDICATOR,
  POPUP_ITEM,
  POPUP_ITEM_SELECTED,
  POPUP_MOTION,
  POPUP_SEPARATOR,
  POPUP_SURFACE,
} from "@louez/ui/lib/popup-styles";
import { cn } from "@louez/utils";

const Select = SelectPrimitive.Root;

function SelectTrigger({
  className,
  size = "default",
  touch = false,
  children,
  ...props
}: SelectPrimitive.Trigger.Props & {
  size?: "sm" | "default" | "lg";
  /** On a touch screen, grows the trigger to a 44px target. No change with a mouse. */
  touch?: boolean;
}) {
  const controlsDisabled = useControlsDisabled();
  return (
    <SelectPrimitive.Trigger
      className={cn(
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
        size === "sm" && "min-h-8 gap-s px-[calc(var(--spacing)*2.5_-_1px)] sm:min-h-7",
        size === "lg" && "min-h-10 sm:min-h-9",
        touch && "pointer-coarse:min-h-11",
        className,
      )}
      data-touch={touch || undefined}
      data-slot="select-trigger"
      {...props}
      disabled={controlsDisabled || props.disabled}
    >
      {children}
      <SelectPrimitive.Icon data-slot="select-icon">
        <ChevronsUpDownIcon className="-me-xs size-4.5 text-muted-foreground transition-colors group-hover/select-trigger:text-foreground sm:size-4" />
      </SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
  );
}

function SelectValue({ className, ...props }: SelectPrimitive.Value.Props) {
  return (
    <SelectPrimitive.Value
      className={cn(
        "data-placeholder:text-muted-foreground flex-1 flex items-center truncate",
        className,
      )}
      data-slot="select-value"
      {...props}
    />
  );
}

function SelectPopup({
  className,
  children,
  side = "bottom",
  sideOffset = 4,
  align = "start",
  alignOffset = 0,
  alignItemWithTrigger = false,
  ...props
}: SelectPrimitive.Popup.Props & {
  side?: SelectPrimitive.Positioner.Props["side"];
  sideOffset?: SelectPrimitive.Positioner.Props["sideOffset"];
  align?: SelectPrimitive.Positioner.Props["align"];
  alignOffset?: SelectPrimitive.Positioner.Props["alignOffset"];
  alignItemWithTrigger?: SelectPrimitive.Positioner.Props["alignItemWithTrigger"];
}) {
  return (
    <SelectPrimitive.Portal>
      <SelectPrimitive.Positioner
        align={align}
        alignItemWithTrigger={alignItemWithTrigger}
        alignOffset={alignOffset}
        className="z-50 select-none"
        data-slot="select-positioner"
        side={side}
        sideOffset={sideOffset}
      >
        <SelectPrimitive.Popup
          className={cn("text-foreground", POPUP_MOTION)}
          data-slot="select-popup"
          {...props}
        >
          <SelectPrimitive.ScrollUpArrow
            className="before:from-card top-0 z-50 flex h-6 w-full cursor-default items-center justify-center before:pointer-events-none before:absolute before:inset-x-px before:top-px before:h-[200%] before:rounded-t-[calc(var(--radius-lg)-1px)] before:bg-linear-to-b before:from-50%"
            data-slot="select-scroll-up-arrow"
          >
            <ChevronUpIcon className="relative size-4.5 sm:size-4" />
          </SelectPrimitive.ScrollUpArrow>
          <div
            className={cn("relative h-full min-w-(--anchor-width)", POPUP_SURFACE)}
            data-slot="select-surface"
          >
            <SelectPrimitive.List
              className={cn("max-h-(--available-height) overflow-y-auto p-xs", className)}
              data-slot="select-list"
            >
              {children}
            </SelectPrimitive.List>
          </div>
          <SelectPrimitive.ScrollDownArrow
            className="before:from-card bottom-0 z-50 flex h-6 w-full cursor-default items-center justify-center before:pointer-events-none before:absolute before:inset-x-px before:bottom-px before:h-[200%] before:rounded-b-[calc(var(--radius-lg)-1px)] before:bg-linear-to-t before:from-50%"
            data-slot="select-scroll-down-arrow"
          >
            <ChevronDownIcon className="relative size-4.5 sm:size-4" />
          </SelectPrimitive.ScrollDownArrow>
        </SelectPrimitive.Popup>
      </SelectPrimitive.Positioner>
    </SelectPrimitive.Portal>
  );
}

function SelectItem({ className, children, ...props }: SelectPrimitive.Item.Props) {
  return (
    <SelectPrimitive.Item
      className={cn(
        POPUP_ITEM,
        POPUP_ITEM_SELECTED,
        "grid grid-cols-[1fr_1rem] gap-m pe-m",
        "in-data-[side=none]:min-w-[calc(var(--anchor-width)+1.25rem)]",
        className,
      )}
      data-slot="select-item"
      {...props}
    >
      <SelectPrimitive.ItemText className="col-start-1 min-w-0 flex items-center">
        {children}
      </SelectPrimitive.ItemText>
      <SelectPrimitive.ItemIndicator className={cn("col-start-2", POPUP_INDICATOR)}>
        <svg
          fill="none"
          height="24"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2"
          viewBox="0 0 24 24"
          width="24"
          xmlns="http://www.w3.org/1500/svg"
        >
          <path d="M5.252 12.7 10.2 18.63 18.748 5.37" />
        </svg>
      </SelectPrimitive.ItemIndicator>
    </SelectPrimitive.Item>
  );
}

function SelectSeparator({ className, ...props }: SelectPrimitive.Separator.Props) {
  return (
    <SelectPrimitive.Separator
      className={cn(POPUP_SEPARATOR, className)}
      data-slot="select-separator"
      {...props}
    />
  );
}

function SelectGroup(props: SelectPrimitive.Group.Props) {
  return <SelectPrimitive.Group data-slot="select-group" {...props} />;
}

function SelectGroupLabel(props: SelectPrimitive.GroupLabel.Props) {
  return (
    <SelectPrimitive.GroupLabel
      className={POPUP_GROUP_LABEL}
      data-slot="select-group-label"
      {...props}
    />
  );
}

export {
  Select,
  SelectTrigger,
  SelectValue,
  SelectPopup,
  SelectPopup as SelectContent,
  SelectItem,
  SelectSeparator,
  SelectGroup,
  SelectGroupLabel,
};

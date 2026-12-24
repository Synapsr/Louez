"use client";

import { useControlsDisabled } from "./disabled-controls-provider";
import { useUiLabels } from "./ui-labels-provider";

import * as React from "react";

import { Combobox as ComboboxPrimitive } from "@base-ui/react/combobox";
import { ChevronsUpDownIcon, XIcon } from "lucide-react";

import { Input } from "@louez/ui/components/input";
import { ScrollArea } from "@louez/ui/components/scroll-area";
import {
  POPUP_GROUP_LABEL,
  POPUP_INDICATOR,
  POPUP_ITEM,
  POPUP_ITEM_SELECTED,
  POPUP_SEPARATOR,
  POPUP_SURFACE,
  POPUP_WRAPPER_MOTION,
} from "@louez/ui/lib/popup-styles";
import { SELECT_TRIGGER, SELECT_TRIGGER_ICON } from "@louez/ui/lib/select-trigger-styles";
import { cn } from "@louez/utils";

const ComboboxContext = React.createContext<{
  chipsRef: React.RefObject<Element | null> | null;
  multiple: boolean;
}>({
  chipsRef: null,
  multiple: false,
});

function Combobox<Value, Multiple extends boolean | undefined = false>(
  props: ComboboxPrimitive.Root.Props<Value, Multiple>,
) {
  const controlsDisabled = useControlsDisabled();
  const chipsRef = React.useRef<Element | null>(null);
  return (
    <ComboboxContext.Provider value={{ chipsRef, multiple: !!props.multiple }}>
      <ComboboxPrimitive.Root {...props} disabled={controlsDisabled || props.disabled} />
    </ComboboxContext.Provider>
  );
}

function ComboboxChipsInput({
  className,
  size,
  ...props
}: Omit<ComboboxPrimitive.Input.Props, "size"> & {
  size?: "sm" | "default" | "lg" | number;
  ref?: React.Ref<HTMLInputElement>;
}) {
  const sizeValue = (size ?? "default") as "sm" | "default" | "lg" | number;

  return (
    <ComboboxPrimitive.Input
      className={cn(
        "min-w-12 flex-1 text-body-l outline-none sm:text-body-m [[data-slot=combobox-chip]+&]:ps-xxs",
        sizeValue === "sm" ? "ps-s" : "ps-m",
        className,
      )}
      data-size={typeof sizeValue === "string" ? sizeValue : undefined}
      data-slot="combobox-chips-input"
      size={typeof sizeValue === "number" ? sizeValue : undefined}
      {...props}
    />
  );
}

function ComboboxInput({
  className,
  showTrigger = true,
  showClear = false,
  startAddon,
  size,
  ...props
}: Omit<ComboboxPrimitive.Input.Props, "size"> & {
  showTrigger?: boolean;
  showClear?: boolean;
  startAddon?: React.ReactNode;
  size?: "sm" | "default" | "lg" | number;
  ref?: React.Ref<HTMLInputElement>;
}) {
  const sizeValue = (size ?? "default") as "sm" | "default" | "lg" | number;

  return (
    <div className="text-foreground relative w-full not-has-[>*.w-full]:w-fit has-disabled:opacity-64">
      {startAddon && (
        <div
          aria-hidden="true"
          className={cn(
            "absolute inset-y-0 start-px z-10 flex items-center",
            "ps-[calc(--spacing(3)-1px)]",
            "pointer-events-none opacity-80",
            "has-[+[data-size=sm]]:ps-[calc(--spacing(2.5)-1px)] [&_svg]:-mx-xxs [&_svg:not([class*='size-'])]:size-4.5 sm:[&_svg:not([class*='size-'])]:size-4",
          )}
          data-slot="combobox-start-addon"
        >
          {startAddon}
        </div>
      )}
      <ComboboxPrimitive.Input
        className={cn(
          startAddon &&
            "*:data-[slot=combobox-input]:ps-[calc(--spacing(8.5)-1px)] data-[size=sm]:*:data-[slot=combobox-input]:ps-[calc(--spacing(7.5)-1px)] sm:*:data-[slot=combobox-input]:ps-[calc(--spacing(8)-1px)] sm:data-[size=sm]:*:data-[slot=combobox-input]:ps-[calc(--spacing(7)-1px)]",
          sizeValue === "sm"
            ? "has-[+[data-slot=combobox-trigger],+[data-slot=combobox-clear]]:*:data-[slot=combobox-input]:pe-xxl"
            : "has-[+[data-slot=combobox-trigger],+[data-slot=combobox-clear]]:*:data-[slot=combobox-input]:pe-[calc(var(--space-xxl)*1.25)]",
          className,
        )}
        data-slot="combobox-input"
        render={<Input className="has-disabled:opacity-100" nativeInput size={sizeValue} />}
        {...props}
      />
      {showTrigger && (
        <ComboboxTrigger
          className={cn(
            "absolute top-1/2 inline-flex size-8 shrink-0 items-center justify-center",
            "corner-s edge-s",
            "-translate-y-1/2 cursor-pointer border-transparent opacity-80 transition-opacity outline-none",
            "hover:opacity-100",
            "has-[+[data-slot=combobox-clear]]:hidden",
            "sm:size-7",
            "pointer-coarse:after:absolute pointer-coarse:after:min-h-11 pointer-coarse:after:min-w-11",
            "[&_svg]:pointer-events-none [&_svg]:shrink-0",
            "[&_svg:not([class*='size-'])]:size-4.5",
            "sm:[&_svg:not([class*='size-'])]:size-4",
            sizeValue === "sm" ? "end-0" : "end-0.5",
          )}
        >
          <ComboboxPrimitive.Icon data-slot="combobox-icon">
            <ChevronsUpDownIcon />
          </ComboboxPrimitive.Icon>
        </ComboboxTrigger>
      )}
      {showClear && (
        <ComboboxClear
          className={cn(
            "absolute top-1/2 inline-flex size-8 shrink-0 items-center justify-center",
            "corner-s edge-s",
            "-translate-y-1/2 cursor-pointer border-transparent opacity-80 transition-opacity outline-none",
            "hover:opacity-100",
            "has-[+[data-slot=combobox-clear]]:hidden",
            "sm:size-7",
            "pointer-coarse:after:absolute pointer-coarse:after:min-h-11 pointer-coarse:after:min-w-11",
            "[&_svg]:pointer-events-none [&_svg]:shrink-0",
            "[&_svg:not([class*='size-'])]:size-4.5",
            "sm:[&_svg:not([class*='size-'])]:size-4",
            sizeValue === "sm" ? "end-0" : "end-0.5",
          )}
        >
          <XIcon />
        </ComboboxClear>
      )}
    </div>
  );
}

function ComboboxTrigger({ className, children, ...props }: ComboboxPrimitive.Trigger.Props) {
  return (
    <ComboboxPrimitive.Trigger className={className} data-slot="combobox-trigger" {...props}>
      {children}
    </ComboboxPrimitive.Trigger>
  );
}

/**
 * A closed field that looks like a select's, for a combobox whose search is in
 * its popup. It keeps the select's slot, which the themes style.
 */
function ComboboxSelectTrigger({ className, children, ...props }: ComboboxPrimitive.Trigger.Props) {
  return (
    <ComboboxTrigger
      className={cn(SELECT_TRIGGER, className)}
      data-slot="select-trigger"
      {...props}
    >
      <span className="flex min-w-0 flex-1 items-center">{children}</span>
      <ComboboxPrimitive.Icon data-slot="combobox-icon">
        <ChevronsUpDownIcon className={SELECT_TRIGGER_ICON} />
      </ComboboxPrimitive.Icon>
    </ComboboxTrigger>
  );
}

function ComboboxPopup({
  className,
  children,
  side = "bottom",
  sideOffset = 4,
  alignOffset,
  align = "start",
  anchor: anchorProp,
  ...props
}: ComboboxPrimitive.Popup.Props & {
  align?: ComboboxPrimitive.Positioner.Props["align"];
  sideOffset?: ComboboxPrimitive.Positioner.Props["sideOffset"];
  alignOffset?: ComboboxPrimitive.Positioner.Props["alignOffset"];
  side?: ComboboxPrimitive.Positioner.Props["side"];
  anchor?: ComboboxPrimitive.Positioner.Props["anchor"];
}) {
  const { chipsRef } = React.useContext(ComboboxContext);
  const anchor = anchorProp ?? chipsRef;

  return (
    <ComboboxPrimitive.Portal>
      <ComboboxPrimitive.Positioner
        align={align}
        alignOffset={alignOffset}
        anchor={anchor}
        className="z-50 select-none"
        data-slot="combobox-positioner"
        side={side}
        sideOffset={sideOffset}
      >
        <span
          className={cn(
            "relative flex max-h-full max-w-(--available-width) min-w-(--anchor-width)",
            POPUP_SURFACE,
            POPUP_WRAPPER_MOTION,
            className,
          )}
          data-slot="combobox-surface"
        >
          <ComboboxPrimitive.Popup
            className="text-foreground flex max-h-[min(var(--available-height),23rem)] flex-1 flex-col"
            data-slot="combobox-popup"
            {...props}
          >
            {children}
          </ComboboxPrimitive.Popup>
        </span>
      </ComboboxPrimitive.Positioner>
    </ComboboxPrimitive.Portal>
  );
}

function ComboboxItem({ className, children, ...props }: ComboboxPrimitive.Item.Props) {
  return (
    <ComboboxPrimitive.Item
      className={cn(
        POPUP_ITEM,
        POPUP_ITEM_SELECTED,
        "grid grid-cols-[1fr_1rem] gap-m pe-m",
        "in-data-[side=none]:min-w-[calc(var(--anchor-width)+1.25rem)]",

        className,
      )}
      data-slot="combobox-item"
      {...props}
    >
      <div className="col-start-1">{children}</div>
      <ComboboxPrimitive.ItemIndicator className={cn("col-start-2", POPUP_INDICATOR)}>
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
      </ComboboxPrimitive.ItemIndicator>
    </ComboboxPrimitive.Item>
  );
}

function ComboboxSeparator({ className, ...props }: ComboboxPrimitive.Separator.Props) {
  return (
    <ComboboxPrimitive.Separator
      className={cn(POPUP_SEPARATOR, "last:hidden", className)}
      data-slot="combobox-separator"
      {...props}
    />
  );
}

function ComboboxGroup({ className, ...props }: ComboboxPrimitive.Group.Props) {
  return (
    <ComboboxPrimitive.Group
      className={cn("[[role=group]+&]:mt-s", className)}
      data-slot="combobox-group"
      {...props}
    />
  );
}

function ComboboxGroupLabel({ className, ...props }: ComboboxPrimitive.GroupLabel.Props) {
  return (
    <ComboboxPrimitive.GroupLabel
      className={cn(POPUP_GROUP_LABEL, className)}
      data-slot="combobox-group-label"
      {...props}
    />
  );
}

function ComboboxEmpty({ className, ...props }: ComboboxPrimitive.Empty.Props) {
  return (
    <ComboboxPrimitive.Empty
      className={cn(
        "text-muted-foreground text-center text-body-l not-empty:p-m sm:text-body-m",
        className,
      )}
      data-slot="combobox-empty"
      {...props}
    />
  );
}

function ComboboxRow({ className, ...props }: ComboboxPrimitive.Row.Props) {
  return <ComboboxPrimitive.Row className={className} data-slot="combobox-row" {...props} />;
}

function ComboboxValue({ ...props }: ComboboxPrimitive.Value.Props) {
  return <ComboboxPrimitive.Value data-slot="combobox-value" {...props} />;
}

function ComboboxList({ className, ...props }: ComboboxPrimitive.List.Props) {
  return (
    // No gutter: the scrollbar overlays the end inset only while scrolling, so
    // a highlighted row sits as far from the right edge as from the left.
    <ScrollArea scrollFade scrollbarClassName="me-px">
      <ComboboxPrimitive.List
        className={cn("not-empty:scroll-py-1 not-empty:px-xs not-empty:py-xs", className)}
        data-slot="combobox-list"
        {...props}
      />
    </ScrollArea>
  );
}

function ComboboxClear({ className, ...props }: ComboboxPrimitive.Clear.Props) {
  return <ComboboxPrimitive.Clear className={className} data-slot="combobox-clear" {...props} />;
}

function ComboboxStatus({ className, ...props }: ComboboxPrimitive.Status.Props) {
  return (
    <ComboboxPrimitive.Status
      className={cn(
        "text-muted-foreground px-l py-m text-body-s font-medium empty:m-zero empty:p-zero",
        className,
      )}
      data-slot="combobox-status"
      {...props}
    />
  );
}

function ComboboxCollection(props: ComboboxPrimitive.Collection.Props) {
  return <ComboboxPrimitive.Collection data-slot="combobox-collection" {...props} />;
}

function ComboboxChips({
  className,
  children,
  startAddon,
  showTrigger = false,
  scrollFade = false,
  triggerLabel,
  ...props
}: ComboboxPrimitive.Chips.Props & {
  startAddon?: React.ReactNode;
  showTrigger?: boolean;
  /** Accessible name of the open-the-list button (e.g. the field's label). */
  triggerLabel?: string;
  /** Keep chips on one line, scrolling horizontally with a fading overlay. */
  scrollFade?: boolean;
}) {
  const { chipsRef } = React.useContext(ComboboxContext);

  return (
    <ComboboxPrimitive.Chips
      className={cn(
        // The chips keep the same xs inset on top, bottom and start: each
        // size's chip height is the field's less its border and that inset,
        // so a single row sits centred and a pill chip is concentric.
        "relative inline-flex min-h-9 w-full flex-wrap gap-xs",
        "py-xs corner-m edge-s ps-xs",
        "text-body-l",
        "border-input bg-background text-foreground ring-ring/24 shadow-none transition-shadow outline-none",
        "focus-within:border-ring",
        "has-aria-invalid:border-destructive/36",
        "has-autofill:bg-foreground/4",
        "focus-within:has-aria-invalid:border-destructive/64 focus-within:has-aria-invalid:ring-destructive/16",
        "dark:not-has-disabled:bg-input/32 dark:has-autofill:bg-foreground/8 dark:has-aria-invalid:ring-destructive/24",
        "*:min-h-6.5",
        "not-dark:bg-clip-padding",
        "before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-lg)-1px)]",
        "not-has-disabled:not-focus-within:not-aria-invalid:before:shadow-[0_1px_--theme(--color-black/4%)]",
        "focus-within:ring-[3px]",
        "has-disabled:pointer-events-none has-disabled:opacity-64",
        "has-data-[size=lg]:min-h-9.5 has-data-[size=lg]:*:min-h-7",
        "has-data-[size=sm]:min-h-7.5 has-data-[size=sm]:*:min-h-5",
        "has-[:disabled,:focus-within,[aria-invalid]]:shadow-none",
        "sm:text-body-m sm:has-data-[size=lg]:min-h-8.5 sm:has-data-[size=lg]:*:min-h-6 sm:has-data-[size=sm]:min-h-6.5 sm:has-data-[size=sm]:*:min-h-4",
        "dark:not-has-disabled:not-focus-within:not-aria-invalid:before:shadow-[0_-1px_--theme(--color-white/6%)]",
        // Back office: no top-edge highlight (it is chained, so hide the layer).
        "in-[.theme-lagon]:before:hidden",
        showTrigger && "pe-[calc(var(--space-xxl)*1.25)]",
        scrollFade && "flex-nowrap",
        className,
      )}
      data-slot="combobox-chips"
      ref={chipsRef as React.Ref<HTMLDivElement> | null}
      {...props}
    >
      {startAddon && (
        <div
          aria-hidden="true"
          className="flex shrink-0 items-center ps-m opacity-80 has-[+[data-slot=combobox-chip]]:pe-m has-[~[data-size=sm]]:ps-s has-[~[data-size=sm]]:has-[+[data-slot=combobox-chip]]:pe-s [&_svg]:pointer-events-none [&_svg]:-ms-xxs [&_svg]:-me-s [&_svg:not([class*='size-'])]:size-4.5 sm:[&_svg:not([class*='size-'])]:size-4"
          data-slot="combobox-start-addon"
        >
          {startAddon}
        </div>
      )}
      {scrollFade ? (
        <ScrollArea
          scrollFade
          scrollbarClassName="data-[orientation=horizontal]:mb-0"
          className="me-s h-auto w-0 min-w-0 flex-1"
        >
          <div className="flex h-full w-max min-w-full items-center gap-xs">{children}</div>
        </ScrollArea>
      ) : (
        children
      )}
      {showTrigger && (
        <ComboboxTrigger
          aria-label={triggerLabel}
          className={cn(
            "absolute top-1/2 end-0.5 inline-flex size-8 shrink-0 items-center justify-center",
            "corner-s edge-s",
            "-translate-y-1/2 cursor-pointer border-transparent opacity-80 transition-opacity outline-none",
            "hover:opacity-100",
            "pointer-coarse:after:absolute pointer-coarse:after:min-h-11 pointer-coarse:after:min-w-11",
            "[&_svg]:pointer-events-none [&_svg]:shrink-0",
            "[&_svg:not([class*='size-'])]:size-4.5",
            "sm:size-7 sm:[&_svg:not([class*='size-'])]:size-4",
          )}
        >
          <ComboboxPrimitive.Icon data-slot="combobox-icon">
            <ChevronsUpDownIcon />
          </ComboboxPrimitive.Icon>
        </ComboboxTrigger>
      )}
    </ComboboxPrimitive.Chips>
  );
}

function ComboboxChip({
  children,
  removeLabel,
  ...props
}: ComboboxPrimitive.Chip.Props & {
  /** Accessible name of the chip's remove button, e.g. « Retirer Soirée ». */
  removeLabel?: string;
}) {
  const uiLabels = useUiLabels();
  return (
    <ComboboxPrimitive.Chip
      className={cn(
        "h-full flex items-center",
        // A full pill, like every chip and tag in the app (categories, filters).
        "corner-full ps-m",
        "text-body-m font-medium",
        "bg-accent text-foreground outline-none",
        "sm:text-xs/(--text-xs--line-height) [&_svg:not([class*='size-'])]:size-4 sm:[&_svg:not([class*='size-'])]:size-3.5",
      )}
      data-slot="combobox-chip"
      {...props}
    >
      {children}
      <ComboboxChipRemove aria-label={removeLabel ?? uiLabels.remove} />
    </ComboboxPrimitive.Chip>
  );
}

function ComboboxChipRemove(props: ComboboxPrimitive.ChipRemove.Props) {
  return (
    <ComboboxPrimitive.ChipRemove
      aria-label="Remove"
      className={cn(
        // A round ground on the ×, inset xxs inside the chip on top, bottom
        // and end: concentric with the chip's pill.
        "ms-xs me-xxs flex size-5.5 shrink-0 items-center justify-center",
        // The chip's height less 2 × xxs, for each field size.
        "in-[[data-slot=combobox-chips]:has([data-size=lg])]:size-6 in-[[data-slot=combobox-chips]:has([data-size=sm])]:size-4",
        "sm:in-[[data-slot=combobox-chips]:has([data-size=lg])]:size-5 sm:in-[[data-slot=combobox-chips]:has([data-size=sm])]:size-3",
        "corner-full cursor-pointer text-muted-foreground outline-none transition-colors",
        "hover:bg-foreground/10 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
        "[&_svg:not([class*='size-'])]:size-4 sm:[&_svg:not([class*='size-'])]:size-3.5",
      )}
      data-slot="combobox-chip-remove"
      {...props}
    >
      <XIcon />
    </ComboboxPrimitive.ChipRemove>
  );
}

const useComboboxFilter = ComboboxPrimitive.useFilter;

export {
  Combobox,
  ComboboxChipsInput,
  ComboboxInput,
  ComboboxTrigger,
  ComboboxSelectTrigger,
  ComboboxPopup,
  ComboboxItem,
  ComboboxSeparator,
  ComboboxGroup,
  ComboboxGroupLabel,
  ComboboxEmpty,
  ComboboxValue,
  ComboboxList,
  ComboboxClear,
  ComboboxStatus,
  ComboboxRow,
  ComboboxCollection,
  ComboboxChips,
  ComboboxChip,
  useComboboxFilter,
};

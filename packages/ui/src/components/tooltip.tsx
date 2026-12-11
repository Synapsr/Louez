"use client";

import { Tooltip as TooltipPrimitive } from "@base-ui/react/tooltip";

import type * as React from "react";

import { KbdShortcut } from "@louez/ui/components/kbd";
import { cn } from "@louez/utils";

const TooltipCreateHandle = TooltipPrimitive.createHandle;

/**
 * Base UI waits 600ms before opening a tooltip, long enough for the pointer to
 * leave before the hint shows. An interface hint has to feel immediate: 80ms
 * still filters a pointer passing through, without the wait being felt.
 */
const TOOLTIP_OPEN_DELAY_MS = 80;

function TooltipProvider({
  delay = TOOLTIP_OPEN_DELAY_MS,
  ...props
}: TooltipPrimitive.Provider.Props) {
  return <TooltipPrimitive.Provider delay={delay} {...props} />;
}

const Tooltip = TooltipPrimitive.Root;

function TooltipTrigger({
  delay = TOOLTIP_OPEN_DELAY_MS,
  ...props
}: TooltipPrimitive.Trigger.Props) {
  return <TooltipPrimitive.Trigger data-slot="tooltip-trigger" delay={delay} {...props} />;
}

function TooltipPopup({
  className,
  align = "center",
  sideOffset = 4,
  side = "top",
  shortcut,
  children,
  ...props
}: TooltipPrimitive.Popup.Props & {
  /**
   * The action's shortcut label (« ⌘⇧K », « N R »), shown after the text as
   * key caps, one shared gap apart. Hidden on a touch screen.
   */
  shortcut?: React.ReactNode;
  align?: TooltipPrimitive.Positioner.Props["align"];
  side?: TooltipPrimitive.Positioner.Props["side"];
  sideOffset?: TooltipPrimitive.Positioner.Props["sideOffset"];
}) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Positioner
        align={align}
        className="z-50 h-(--positioner-height) w-(--positioner-width) max-w-(--available-width) transition-[top,left,right,bottom,transform] data-instant:transition-none"
        data-slot="tooltip-positioner"
        side={side}
        sideOffset={sideOffset}
      >
        <TooltipPrimitive.Popup
          className={cn(
            "relative flex h-(--popup-height,auto) w-(--popup-width,auto)",
            "corner-s edge-s",
            "text-balance text-body-s",
            "origin-(--transform-origin) bg-card text-foreground shadow-raised transition-[width,height,scale,opacity]",
            "not-dark:bg-clip-padding",
            "before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-md)-1px)] before:shadow-[0_1px_--theme(--color-black/4%)]",
            "data-ending-style:scale-98",
            "data-starting-style:scale-98",
            "data-ending-style:opacity-0",
            "data-starting-style:opacity-0",
            "data-instant:duration-0",
            "dark:before:shadow-[0_-1px_--theme(--color-white/6%)]",
            "in-[.theme-lagon]:bg-clip-border in-[.theme-lagon]:before:hidden",
            className,
          )}
          data-slot="tooltip-popup"
          {...props}
        >
          <TooltipPrimitive.Viewport
            className={cn(
              "relative size-full overflow-clip [--viewport-inline-padding:calc(var(--spacing)*2)]",
              "px-(--viewport-inline-padding) py-xs",
              "data-instant:transition-none",
              "**:data-current:data-ending-style:opacity-0 **:data-current:data-starting-style:opacity-0 **:data-previous:data-ending-style:opacity-0 **:data-previous:data-starting-style:opacity-0 **:data-current:w-[calc(var(--popup-width)-2*var(--viewport-inline-padding)-2px)] **:data-previous:w-[calc(var(--popup-width)-2*var(--viewport-inline-padding)-2px)] **:data-previous:truncate **:data-current:opacity-100 **:data-previous:opacity-100 **:data-current:transition-opacity **:data-previous:transition-opacity",
            )}
            data-slot="tooltip-viewport"
          >
            {shortcut ? (
              <span className="flex items-center gap-m" data-slot="tooltip-label">
                <span>{children}</span>
                <KbdShortcut keys={shortcut} className="pointer-coarse:hidden" />
              </span>
            ) : (
              children
            )}
          </TooltipPrimitive.Viewport>
        </TooltipPrimitive.Popup>
      </TooltipPrimitive.Positioner>
    </TooltipPrimitive.Portal>
  );
}

export {
  TooltipCreateHandle,
  TooltipProvider,
  Tooltip,
  TooltipTrigger,
  TooltipPopup,
  TooltipPopup as TooltipContent,
};

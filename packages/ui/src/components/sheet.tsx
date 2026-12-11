"use client";

import { Dialog as SheetPrimitive } from "@base-ui/react/dialog";
import { XIcon } from "lucide-react";
import { cn } from "@louez/utils";
import {
  MODAL_DISMISS_ATTRIBUTE,
  MODAL_FOOTER_DISMISS_START,
} from "@louez/ui/lib/modal-footer";
import { Button } from "./button";
import { ScrollArea } from "./scroll-area";
import { useUiLabels } from "./ui-labels-provider";

const Sheet = SheetPrimitive.Root;

const SheetPortal = SheetPrimitive.Portal;

function SheetTrigger(props: SheetPrimitive.Trigger.Props) {
  return <SheetPrimitive.Trigger data-slot="sheet-trigger" {...props} />;
}

function SheetClose(props: SheetPrimitive.Close.Props) {
  // `data-dismiss` reaches the rendered button: the footer puts it at its start.
  return <SheetPrimitive.Close data-slot="sheet-close" {...MODAL_DISMISS_ATTRIBUTE} {...props} />;
}

function SheetBackdrop({ className, ...props }: SheetPrimitive.Backdrop.Props) {
  return (
    <SheetPrimitive.Backdrop
      className={cn(
        "fixed inset-0 z-50 bg-black/32 backdrop-blur-sm transition-all duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0",
        className,
      )}
      data-slot="sheet-backdrop"
      {...props}
    />
  );
}

function SheetViewport({
  className: _className,
  side,
  variant = "default",
  ...props
}: SheetPrimitive.Viewport.Props & {
  side?: "right" | "left" | "top" | "bottom";
  variant?: "default" | "inset";
}) {
  return (
    <SheetPrimitive.Viewport
      className={cn(
        "fixed inset-0 z-50 grid",
        side === "bottom" && "grid grid-rows-[1fr_auto] pt-[calc(var(--space-xxl)*2)]",
        side === "top" && "grid grid-rows-[auto_1fr] pb-[calc(var(--space-xxl)*2)]",
        side === "left" && "flex justify-start",
        side === "right" && "flex justify-end",
        variant === "inset" && "sm:p-xl",
      )}
      data-slot="sheet-viewport"
      {...props}
    />
  );
}

function SheetPopup({
  className,
  children,
  showCloseButton = true,
  side = "right",
  variant = "default",
  ...props
}: SheetPrimitive.Popup.Props & {
  showCloseButton?: boolean;
  side?: "right" | "left" | "top" | "bottom";
  variant?: "default" | "inset";
}) {
  const uiLabels = useUiLabels();
  return (
    <SheetPortal>
      <SheetBackdrop />
      <SheetViewport side={side} variant={variant}>
        <SheetPrimitive.Popup
          className={cn(
            "relative flex max-h-full min-h-0 w-full min-w-0 flex-col bg-card not-dark:bg-clip-padding text-foreground shadow-lg/5 transition-[opacity,translate] duration-200 ease-in-out will-change-transform before:pointer-events-none before:absolute before:inset-0 before:shadow-[0_1px_--theme(--color-black/4%)] data-ending-style:opacity-0 data-starting-style:opacity-0 max-sm:before:hidden dark:before:shadow-[0_-1px_--theme(--color-white/6%)]",
            // Back office: a sheet's panel has no inner highlight, the overlay
            // elevation carries its edge (so the border goes), and a bottom
            // sheet opens on a 20px top edge.
            "in-[.theme-lagon]:before:hidden in-[.theme-lagon]:shadow-overlay in-[.theme-lagon]:border-transparent",
            side === "bottom" &&
              "row-start-2 edge-t-s data-ending-style:translate-y-8 data-starting-style:translate-y-8 in-[.theme-lagon]:corner-t-xl",
            side === "top" &&
              "data-ending-style:-translate-y-8 data-starting-style:-translate-y-8 edge-b-s",
            side === "left" &&
              "data-ending-style:-translate-x-8 data-starting-style:-translate-x-8 w-[calc(100%-(var(--spacing)*12))] max-w-md edge-e-s",
            side === "right" &&
              "col-start-2 w-[calc(100%-(var(--spacing)*12))] max-w-md edge-s-s data-ending-style:translate-x-8 data-starting-style:translate-x-8",
            variant === "inset" &&
              "before:hidden sm:corner-xl sm:edge-s sm:before:rounded-[calc(var(--radius-2xl)-1px)] sm:**:data-[slot=sheet-footer]:rounded-b-[calc(var(--radius-2xl)-1px)] in-[.theme-lagon]:sm:corner-xl in-[.theme-lagon]:sm:**:data-[slot=sheet-footer]:corner-b-xl",
            className,
          )}
          data-slot="sheet-popup"
          {...props}
        >
          {children}
          {showCloseButton && (
            <SheetPrimitive.Close
              aria-label={uiLabels.close}
              className="absolute end-2 top-2"
              render={
                <Button
                  className="max-sm:size-11 max-sm:bg-muted max-sm:text-muted-foreground"
                  size="icon"
                  variant="ghost"
                />
              }
            >
              <XIcon />
            </SheetPrimitive.Close>
          )}
        </SheetPrimitive.Popup>
      </SheetViewport>
    </SheetPortal>
  );
}

function SheetHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "flex flex-col gap-m p-xxl in-[[data-slot=sheet-popup]:has([data-slot=sheet-panel])]:pb-l max-sm:pb-xl",
        className,
      )}
      data-slot="sheet-header"
      {...props}
    />
  );
}

function SheetFooter({
  className,
  variant = "default",
  ...props
}: React.ComponentProps<"div"> & {
  variant?: "default" | "bare";
}) {
  return (
    <div
      className={cn(
        "flex flex-col-reverse gap-m",
        // The header's and the panel's inset on every width, the phone too.
        "px-xxl",
        "max-sm:[&_[data-slot=button]]:min-h-12 max-sm:[&_[data-slot=button]]:min-w-12 sm:flex-row sm:justify-end",
        MODAL_FOOTER_DISMISS_START,
        variant === "default" &&
          "edge-t-s bg-muted/72 pt-l pb-[calc(env(safe-area-inset-bottom,0px)+--spacing(3))] sm:py-xl",
        variant === "bare" &&
          "in-[[data-slot=sheet-popup]:has([data-slot=sheet-panel])]:pt-l pt-l pb-[calc(env(safe-area-inset-bottom,0px)+--spacing(4))] sm:pt-xl sm:pb-xxl",
        className,
      )}
      data-band={variant === "default" || undefined}
      data-slot="sheet-footer"
      {...props}
    />
  );
}

function SheetTitle({ className, ...props }: SheetPrimitive.Title.Props) {
  return (
    <SheetPrimitive.Title
      className={cn("font-heavy text-body-xl leading-none", className)}
      data-slot="sheet-title"
      {...props}
    />
  );
}

function SheetDescription({ className, ...props }: SheetPrimitive.Description.Props) {
  return (
    <SheetPrimitive.Description
      className={cn("text-muted-foreground text-body-m", className)}
      data-slot="sheet-description"
      {...props}
    />
  );
}

function SheetPanel({
  className,
  scrollFade = true,
  ...props
}: React.ComponentProps<"div"> & { scrollFade?: boolean }) {
  return (
    <ScrollArea scrollFade={scrollFade}>
      <div
        className={cn(
          "p-xxl in-[[data-slot=sheet-popup]:has([data-slot=sheet-header])]:pt-xs",
          // 24px above the footer: the full padding over a band, 8px over
          // bare actions, whose own top padding makes up the rest.
          "in-[[data-slot=sheet-popup]:has([data-slot=sheet-footer]:not([data-band]))]:pb-m",
          className,
        )}
        data-slot="sheet-panel"
        {...props}
      />
    </ScrollArea>
  );
}

export {
  Sheet,
  SheetTrigger,
  SheetPortal,
  SheetClose,
  SheetBackdrop,
  SheetBackdrop as SheetOverlay,
  SheetPopup,
  SheetPopup as SheetContent,
  SheetHeader,
  SheetFooter,
  SheetTitle,
  SheetDescription,
  SheetPanel,
};

"use client";

import { Drawer as DrawerPrimitive } from "@base-ui/react/drawer";
import { XIcon } from "lucide-react";
import type React from "react";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { cn } from "@louez/utils";
import { MODAL_DISMISS_ATTRIBUTE, MODAL_FOOTER_DISMISS_START } from "@louez/ui/lib/modal-footer";
import { INITIAL_VIRTUAL_KEYBOARD, nextVirtualKeyboard } from "@louez/ui/lib/virtual-keyboard";

import { Button } from "./button";
import { ScrollArea } from "./scroll-area";
import { useUiLabels } from "./ui-labels-provider";

type DrawerPosition = "right" | "left" | "top" | "bottom";

const DrawerContext = createContext<{ position: DrawerPosition }>({
  position: "bottom",
});
const DrawerKeyboardContext = createContext(false);

const useDrawerKeyboardOpen = () => useContext(DrawerKeyboardContext);

const directionMap: Record<DrawerPosition, DrawerPrimitive.Root.Props["swipeDirection"]> = {
  bottom: "down",
  left: "left",
  right: "right",
  top: "up",
};

function Drawer({
  swipeDirection,
  position = "bottom",
  ...props
}: DrawerPrimitive.Root.Props & {
  position?: DrawerPosition;
}) {
  return (
    <DrawerContext.Provider value={{ position }}>
      <DrawerPrimitive.Root swipeDirection={swipeDirection ?? directionMap[position]} {...props} />
    </DrawerContext.Provider>
  );
}

const DrawerPortal = DrawerPrimitive.Portal;

function DrawerTrigger(props: DrawerPrimitive.Trigger.Props) {
  return <DrawerPrimitive.Trigger data-slot="drawer-trigger" {...props} />;
}

function DrawerClose(props: DrawerPrimitive.Close.Props) {
  // `data-dismiss` reaches the rendered button: the footer puts it at its start.
  return <DrawerPrimitive.Close data-slot="drawer-close" {...MODAL_DISMISS_ATTRIBUTE} {...props} />;
}

function DrawerBackdrop({ className, ...props }: DrawerPrimitive.Backdrop.Props) {
  return (
    <DrawerPrimitive.Backdrop
      className={cn(
        // Fixed on iOS too: an `absolute` backdrop sits at the top of the
        // document, so on a page scrolled down (the storefront, the phone
        // dashboard) it dims only what is left of the first screen.
        "fixed inset-0 z-50 bg-black/32 opacity-[calc(1-var(--drawer-swipe-progress))] backdrop-blur-sm transition-opacity duration-450 ease-[cubic-bezier(0.32,0.72,0,1)] data-ending-style:opacity-0 data-starting-style:opacity-0 data-ending-style:duration-[calc(var(--drawer-swipe-strength)*400ms)] data-swiping:duration-0",
        className,
      )}
      data-slot="drawer-backdrop"
      {...props}
    />
  );
}

function DrawerViewport({
  className,
  position,
  style,
  variant = "default",
  ...props
}: DrawerPrimitive.Viewport.Props & {
  position: DrawerPosition;
  variant?: "default" | "straight" | "inset";
}) {
  const visualViewport = useVisualViewportBounds(position === "bottom");
  const viewportStyle = {
    ...style,
    "--drawer-visual-viewport-height": visualViewport.height
      ? `${visualViewport.height}px`
      : "100dvh",
    "--drawer-visual-viewport-top": `${visualViewport.offsetTop}px`,
  } as React.CSSProperties;

  return (
    <DrawerKeyboardContext.Provider value={visualViewport.keyboardOpen}>
      <DrawerPrimitive.Viewport
        className={cn(
          "fixed inset-x-0 top-(--drawer-visual-viewport-top,0px) bottom-auto z-50 h-(--drawer-visual-viewport-height,100dvh) touch-none [--bleed:--spacing(12)] [--inset:--spacing(0)]",
          position === "bottom" && "grid grid-rows-[1fr_auto] pt-[calc(var(--space-xxl)*2)]",
          position === "top" && "grid grid-rows-[auto_1fr] pb-[calc(var(--space-xxl)*2)]",
          position === "left" && "flex justify-start",
          position === "right" && "flex justify-end",
          variant === "inset" && "px-(--inset) sm:[--inset:--spacing(4)]",
          variant === "inset" && position !== "bottom" && "pt-(--inset)",
          variant === "inset" && position !== "top" && "pb-(--inset)",
          className,
        )}
        data-slot="drawer-viewport"
        data-virtual-keyboard-open={visualViewport.keyboardOpen ? "" : undefined}
        style={viewportStyle}
        {...props}
      />
    </DrawerKeyboardContext.Provider>
  );
}

type VisualViewportBounds = {
  height: number;
  keyboardOpen: boolean;
  offsetTop: number;
};

const TEXT_ENTRY_INPUT_TYPES = new Set([
  "email",
  "number",
  "password",
  "search",
  "tel",
  "text",
  "url",
]);
const VIRTUAL_KEYBOARD_MEDIA_QUERY = "(max-width: 639px)";

function isTextEntryElement(element: Element | null): boolean {
  return (
    (element instanceof HTMLInputElement &&
      !element.readOnly &&
      element.inputMode !== "none" &&
      TEXT_ENTRY_INPUT_TYPES.has(element.type)) ||
    (element instanceof HTMLTextAreaElement && !element.readOnly) ||
    (element instanceof HTMLElement && element.isContentEditable)
  );
}

function useVisualViewportBounds(enabled: boolean): VisualViewportBounds {
  const [bounds, setBounds] = useState<VisualViewportBounds>({
    height: 0,
    keyboardOpen: false,
    offsetTop: 0,
  });

  useEffect(() => {
    if (!enabled || typeof window === "undefined" || !window.visualViewport) {
      setBounds({ height: 0, keyboardOpen: false, offsetTop: 0 });
      return;
    }

    const visualViewport = window.visualViewport;
    let keyboard = INITIAL_VIRTUAL_KEYBOARD;
    const updateBounds = () => {
      keyboard = nextVirtualKeyboard(keyboard, {
        textEntryFocused:
          window.matchMedia(VIRTUAL_KEYBOARD_MEDIA_QUERY).matches &&
          isTextEntryElement(document.activeElement),
        height: visualViewport.height,
        width: window.innerWidth,
      });
      const nextBounds = {
        height: Math.round(visualViewport.height),
        keyboardOpen: keyboard.open,
        offsetTop: Math.round(visualViewport.offsetTop),
      };

      setBounds((currentBounds) =>
        currentBounds.height === nextBounds.height &&
        currentBounds.keyboardOpen === nextBounds.keyboardOpen &&
        currentBounds.offsetTop === nextBounds.offsetTop
          ? currentBounds
          : nextBounds,
      );
    };

    let focusFrame = 0;
    const updateBoundsAfterFocusChange = () => {
      window.cancelAnimationFrame(focusFrame);
      focusFrame = window.requestAnimationFrame(updateBounds);
    };

    updateBounds();
    visualViewport.addEventListener("resize", updateBounds);
    visualViewport.addEventListener("scroll", updateBounds);
    document.addEventListener("focusin", updateBoundsAfterFocusChange);
    document.addEventListener("focusout", updateBoundsAfterFocusChange);

    return () => {
      window.cancelAnimationFrame(focusFrame);
      visualViewport.removeEventListener("resize", updateBounds);
      visualViewport.removeEventListener("scroll", updateBounds);
      document.removeEventListener("focusin", updateBoundsAfterFocusChange);
      document.removeEventListener("focusout", updateBoundsAfterFocusChange);
    };
  }, [enabled]);

  return bounds;
}

/**
 * Safari's floating toolbar (iOS 26) covers the foot of the screen with
 * whatever lies in the document under it: fixed layers end at its top edge,
 * so below a bottom drawer it showed the page, undimmed. While the drawer is
 * open (the page's scroll is locked), a block of the drawer's own colour sits
 * in the document right under the screen's edge, and the drawer reads as
 * running on under the toolbar. Phones only, Safari's tab only: an
 * installed app (standalone) has no toolbar to fill. It sits under the drawer
 * (z-40): wherever a late measure leaves it, it can never cover the drawer.
 */
function DrawerToolbarFill({ popupRef }: { popupRef: React.RefObject<HTMLDivElement | null> }) {
  const [fill, setFill] = useState<{ top: number; color: string } | null>(null);

  useEffect(() => {
    // The Louez app (`<html data-native-app>`) has no toolbar to fill either.
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      ("standalone" in navigator && navigator.standalone === true) ||
      document.documentElement.hasAttribute("data-native-app");
    if (standalone || !window.CSS?.supports("-webkit-touch-callout", "none")) return;

    let frame = 0;
    const viewport = window.visualViewport;
    // Under the visible area's foot, in document coordinates: below the
    // toolbar, and with the keyboard up, between the drawer and the keyboard
    // (where Safari floats its address bar).
    const measure = () => {
      const popup = popupRef.current;
      if (!popup) return;
      // `pageTop` is already in document coordinates: with the keyboard up,
      // iOS counts the visible area's pan in `scrollY` too.
      const bottom = viewport
        ? viewport.pageTop + viewport.height
        : window.scrollY + window.innerHeight;
      const next = {
        top: Math.round(bottom),
        color: window.getComputedStyle(popup).backgroundColor,
      };
      setFill((current) =>
        current?.top === next.top && current.color === next.color ? current : next,
      );
    };
    // The keyboard going away moves the visible area and the document's
    // scroll in separate events, some on the window: measure on all of them,
    // once more on the next frame.
    const remeasure = () => {
      measure();
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(measure);
    };
    remeasure();
    viewport?.addEventListener("resize", remeasure);
    viewport?.addEventListener("scroll", remeasure);
    window.addEventListener("resize", remeasure);
    window.addEventListener("scroll", remeasure, { passive: true });
    return () => {
      window.cancelAnimationFrame(frame);
      viewport?.removeEventListener("resize", remeasure);
      viewport?.removeEventListener("scroll", remeasure);
      window.removeEventListener("resize", remeasure);
      window.removeEventListener("scroll", remeasure);
    };
  }, [popupRef]);

  if (!fill || typeof document === "undefined") return null;
  return createPortal(
    <div
      aria-hidden
      className="pointer-events-none absolute inset-x-0 z-40 h-[50vh] sm:hidden"
      style={{ top: fill.top, backgroundColor: fill.color }}
      data-slot="drawer-toolbar-fill"
    />,
    document.body,
  );
}

function DrawerPopup({
  className,
  children,
  showCloseButton = false,
  showHandle = true,
  position: positionProp,
  variant = "default",
  pinFooter = false,
  ref,
  initialFocus,
  ...props
}: DrawerPrimitive.Popup.Props & {
  showCloseButton?: boolean;
  showHandle?: boolean;
  position?: DrawerPosition;
  variant?: "default" | "straight" | "inset";
  /**
   * Keeps the footer in view with the phone's keyboard up too: the panel
   * alone scrolls. For a sheet whose action must always show; a form leaves
   * it off, and the keyboard's layout scrolls it all to give its fields room.
   */
  pinFooter?: boolean;
  ref?: React.Ref<HTMLDivElement>;
}) {
  const { position: contextPosition } = useContext(DrawerContext);
  const position = positionProp ?? contextPosition;
  const uiLabels = useUiLabels();
  const popupRef = useRef<HTMLDivElement | null>(null);
  const setPopupRef = useCallback(
    (node: HTMLDivElement | null) => {
      popupRef.current = node;
      if (typeof ref === "function") {
        const cleanup = ref(node);
        if (cleanup)
          return () => {
            popupRef.current = null;
            cleanup();
          };
      } else if (ref) ref.current = node;
    },
    [ref],
  );
  // On a phone a drawer never opens on a text field: the keyboard would rise
  // while the drawer slides in and leave it half placed. The drawer takes the
  // focus instead, and the field gets it at the first tap.
  const resolveInitialFocus = useCallback(
    (openType: Parameters<Extract<typeof initialFocus, (...args: never[]) => unknown>>[0]) => {
      const target =
        typeof initialFocus === "function"
          ? initialFocus(openType)
          : initialFocus && typeof initialFocus === "object"
            ? initialFocus.current
            : initialFocus;
      if (
        target instanceof HTMLElement &&
        isTextEntryElement(target) &&
        window.matchMedia(VIRTUAL_KEYBOARD_MEDIA_QUERY).matches
      ) {
        return popupRef.current ?? false;
      }
      return target ?? true;
    },
    [initialFocus],
  );

  return (
    <DrawerPortal>
      <DrawerBackdrop />
      {position === "bottom" && <DrawerToolbarFill popupRef={popupRef} />}
      <DrawerViewport position={position} variant={variant}>
        <DrawerPrimitive.Popup
          ref={setPopupRef}
          initialFocus={
            initialFocus === undefined || typeof initialFocus === "boolean"
              ? initialFocus
              : resolveInitialFocus
          }
          className={cn(
            "relative flex max-h-full min-h-0 w-full min-w-0 flex-col bg-card text-foreground shadow-lg/5 outline-none transition-[transform,box-shadow,height,background-color] duration-450 ease-[cubic-bezier(0.32,0.72,0,1)] will-change-transform [--inset:--spacing(0)] before:pointer-events-none before:absolute before:inset-0 before:shadow-[0_1px_--theme(--color-black/4%)] after:pointer-events-none after:absolute after:bg-card data-swiping:select-none data-ending-style:shadow-transparent data-starting-style:shadow-transparent data-ending-style:duration-[calc(var(--drawer-swipe-strength)*400ms)] dark:before:shadow-[0_-1px_--theme(--color-white/6%)]",
            "touch-none",
            !pinFooter &&
              "max-sm:in-data-virtual-keyboard-open:!block max-sm:in-data-virtual-keyboard-open:overflow-y-auto max-sm:in-data-virtual-keyboard-open:overscroll-none max-sm:in-data-virtual-keyboard-open:touch-pan-y max-sm:in-data-virtual-keyboard-open:[&>form]:!contents",
            // Once the popup is its own scroll container, the overscroll bleed
            // strip (`after:top-full`) resolves against the *visible* height
            // and scrolls with the content — an opaque 48px band gliding over
            // whatever you scroll past. No swipe happens while typing anyway.
            !pinFooter &&
              "max-sm:in-data-virtual-keyboard-open:after:hidden max-sm:in-data-virtual-keyboard-open:before:hidden",
            position === "bottom" &&
              "row-start-2 edge-t-s data-ending-style:transform-[translateY(calc(100%+env(safe-area-inset-bottom,0px)+var(--inset)))] data-starting-style:transform-[translateY(calc(100%+env(safe-area-inset-bottom,0px)+var(--inset)))] transform-[translateY(var(--drawer-swipe-movement-y))] after:inset-x-0 after:top-full after:h-(--bleed)",
            position === "top" &&
              "edge-b-s data-ending-style:transform-[translateY(calc(-100%-var(--inset)))] data-starting-style:transform-[translateY(calc(-100%-var(--inset)))] transform-[translateY(var(--drawer-swipe-movement-y))] after:inset-x-0 after:bottom-full after:h-(--bleed)",
            position === "left" &&
              "w-[calc(100%-(--spacing(12)))] max-w-md edge-e-s data-ending-style:transform-[translateX(calc(-100%-var(--inset)))] data-starting-style:transform-[translateX(calc(-100%-var(--inset)))] transform-[translateX(var(--drawer-swipe-movement-x))] after:inset-y-0 after:end-full after:w-(--bleed)",
            position === "right" &&
              "col-start-2 w-[calc(100%-(--spacing(12)))] max-w-md edge-s-s data-ending-style:transform-[translateX(calc(100%+var(--inset)))] data-starting-style:transform-[translateX(calc(100%+var(--inset)))] transform-[translateX(var(--drawer-swipe-movement-x))] after:inset-y-0 after:start-full after:w-(--bleed)",
            variant !== "straight" &&
              cn(
                position === "bottom" && "corner-t-xl in-[.theme-lagon]:corner-t-xl",
                position === "top" && "corner-b-xl in-[.theme-lagon]:corner-b-xl",
                position === "left" && "corner-e-xl in-[.theme-lagon]:corner-e-xl",
                position === "right" && "corner-s-xl in-[.theme-lagon]:corner-s-xl",
              ),
            // Back office: a sheet's panel is 20px and flat (no inner highlight).
            "in-[.theme-lagon]:before:hidden",
            variant === "default" &&
              cn(
                position === "bottom" && "before:rounded-t-[calc(var(--radius-2xl)-1px)]",
                position === "top" && "before:rounded-b-[calc(var(--radius-2xl)-1px)]",
                position === "left" && "before:rounded-e-[calc(var(--radius-2xl)-1px)]",
                position === "right" && "before:rounded-s-[calc(var(--radius-2xl)-1px)]",
              ),
            variant === "inset" &&
              // The viewport's gap has to travel with the exit transform, or
              // the popup stops a gap's width short of the edge and the last
              // sliver of it snaps away instead of sliding out.
              "before:hidden sm:corner-xl sm:edge-s sm:[--inset:--spacing(4)] sm:after:bg-transparent sm:before:rounded-[calc(var(--radius-2xl)-1px)] in-[.theme-lagon]:sm:corner-xl in-[.theme-lagon]:sm:border-transparent in-[.theme-lagon]:sm:shadow-overlay",
            className,
          )}
          data-slot="drawer-popup"
          {...props}
        >
          {/* Grab handle: the whole popup is swipeable, so this is a hint and
              nothing more — it must not swallow the swipe it advertises.
              Sticky, not fixed: it belongs to the sheet and has to travel with
              the swipe transform, and it stays pinned to the top edge once the
              virtual keyboard turns the popup itself into the scroll container.
              The negative bottom margin cancels its own footprint, so the
              header keeps its own top padding.
              Hidden when the sheet can't be swiped away — a handle that
              advertises a dismissal the sheet refuses is worse than none. */}
          {position === "bottom" && showHandle && (
            <div
              aria-hidden
              className={cn(
                "sticky top-2 z-10 h-1 w-9 shrink-0",
                "mx-auto mt-m -mb-l corner-full",
                "pointer-events-none bg-muted-foreground/25 transition-colors",
                "in-data-swiping:bg-muted-foreground/40",
                // On a dialog's hero sky, grey vanishes: the handle turns white,
                // also when the header sits inside a wrapper such as a form.
                "[&:has(~[data-slot=dialog-header][data-layout=hero])]:bg-white/64",
                "[&:has(~*_[data-slot=dialog-header][data-layout=hero])]:bg-white/64",
              )}
              data-slot="drawer-handle"
            />
          )}
          {pinFooter ? (
            // Its panel lays out as without a keyboard: it keeps the scroll.
            <DrawerKeyboardContext.Provider value={false}>
              {children}
            </DrawerKeyboardContext.Provider>
          ) : (
            children
          )}
          {showCloseButton && (
            <DrawerPrimitive.Close
              aria-label={uiLabels.close}
              className="absolute end-2 top-2"
              render={
                // Ghost reads as nothing on a busy sheet; on the phone the
                // close adopts the tertiary look (muted disc), as native
                // sheets do. Desktop side drawers keep the quiet ghost.
                <Button
                  className="max-sm:size-11 max-sm:bg-muted max-sm:text-muted-foreground"
                  size="icon"
                  variant="ghost"
                />
              }
            >
              <XIcon />
            </DrawerPrimitive.Close>
          )}
        </DrawerPrimitive.Popup>
      </DrawerViewport>
    </DrawerPortal>
  );
}

function DrawerHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "flex cursor-default flex-col gap-m p-xxl in-[[data-slot=drawer-popup]:has([data-slot=drawer-panel])]:pb-l max-sm:pb-xl",
        className,
      )}
      data-slot="drawer-header"
      {...props}
    />
  );
}

function DrawerFooter({
  className,
  variant = "default",
  ...props
}: React.ComponentProps<"div"> & {
  variant?: "default" | "bare";
}) {
  return (
    <div
      className={cn(
        "flex flex-col-reverse gap-m px-xl sm:flex-row sm:justify-end sm:px-xxl",
        MODAL_FOOTER_DISMISS_START,
        // Mobile actions read as a native bottom sheet: full-width stacked
        // buttons on the same inset as the header, ending just above the home
        // indicator instead of a safe area stacked on top of a padding.
        "max-sm:gap-xs max-sm:px-xxl max-sm:pt-xl max-sm:pb-[max(calc(env(safe-area-inset-bottom,0px)+--spacing(2)),--spacing(6))]",
        // Scrolling above the keyboard, the safe area is covered anyway — a
        // plain padding keeps the end of the scroll from feeling hollow.
        "max-sm:in-data-virtual-keyboard-open:pb-xl!",
        "max-sm:**:data-[slot=button]:h-12 max-sm:**:data-[slot=button]:w-full max-sm:**:data-[slot=button]:corner-l in-[.theme-lagon]:max-sm:**:data-[slot=button]:corner-full",
        "max-sm:**:data-[slot=button]:text-body-m max-sm:**:data-[slot=button]:font-heavy",
        variant === "default" &&
          // The toolbar band is a desktop affordance; on the phone the actions
          // sit directly on the sheet surface, as native sheets do.
          "edge-t-s bg-muted/72 pt-l pb-[calc(env(safe-area-inset-bottom,0px)+--spacing(3))] max-sm:edge-t-none max-sm:bg-transparent sm:pt-xl sm:pb-[calc(env(safe-area-inset-bottom,0px)+--spacing(4))]",
        variant === "bare" &&
          "in-[[data-slot=drawer-popup]:has([data-slot=drawer-panel])]:pt-l pt-l pb-[calc(env(safe-area-inset-bottom,0px)+--spacing(4))] sm:pt-xl sm:pb-[calc(env(safe-area-inset-bottom,0px)+--spacing(6))]",
        className,
      )}
      data-band={variant === "default" || undefined}
      data-slot="drawer-footer"
      {...props}
    />
  );
}

function DrawerTitle({ className, ...props }: DrawerPrimitive.Title.Props) {
  return (
    <DrawerPrimitive.Title
      className={cn("text-body-xl leading-none font-heavy", className)}
      data-slot="drawer-title"
      {...props}
    />
  );
}

function DrawerDescription({ className, ...props }: DrawerPrimitive.Description.Props) {
  return (
    <DrawerPrimitive.Description
      className={cn("text-muted-foreground text-body-m", className)}
      data-slot="drawer-description"
      {...props}
    />
  );
}

function DrawerPanel({
  className,
  scrollFade = true,
  ...props
}: React.ComponentProps<"div"> & { scrollFade?: boolean }) {
  const keyboardOpen = useDrawerKeyboardOpen();

  return (
    <ScrollArea
      className={cn("touch-auto", keyboardOpen && "!contents")}
      scrollFade={!keyboardOpen && scrollFade}
      scrollbarClassName={cn(keyboardOpen && "!hidden")}
      viewportClassName={cn(keyboardOpen && "!contents !mask-none")}
    >
      <div
        className={cn(
          "p-xxl in-[[data-slot=drawer-popup]:has([data-slot=drawer-header])]:pt-xs",
          // 24px above the footer: the full padding over a band, 8px over
          // bare actions, whose own top padding makes up the rest. On the
          // phone every footer is bandless, `data-band` or not.
          "in-[[data-slot=drawer-popup]:has([data-slot=drawer-footer]:not([data-band]))]:pb-m",
          "max-sm:in-[[data-slot=drawer-popup]:has([data-slot=drawer-footer])]:pb-m",
          className,
        )}
        data-slot="drawer-panel"
        {...props}
      />
    </ScrollArea>
  );
}

export {
  Drawer,
  DrawerBackdrop,
  DrawerClose,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerPanel,
  DrawerPopup,
  DrawerPortal,
  DrawerTitle,
  DrawerTrigger,
  DrawerViewport,
  useDrawerKeyboardOpen,
};

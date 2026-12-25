"use client";

import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { Drawer as DrawerPrimitive } from "@base-ui/react/drawer";
import { cva } from "class-variance-authority";
import { XIcon } from "lucide-react";
import type React from "react";
import { createContext, useContext, useState } from "react";

import { cn } from "@louez/utils";

import {
  type DialogMobileVariant,
  DialogModeContext,
  useDialogMode,
  useResolvedDialogMode,
} from "@louez/ui/hooks/use-dialog-mode";
import { MODAL_DISMISS_ATTRIBUTE, MODAL_FOOTER_DISMISS_START } from "@louez/ui/lib/modal-footer";

import { Button } from "./button";
import { IconTile, type IconTileProps } from "./icon-tile";
import {
  DrawerBackdrop,
  DrawerPopup,
  DrawerPortal,
  DrawerViewport,
  useDrawerKeyboardOpen,
} from "./drawer";
import { ScrollArea } from "./scroll-area";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip";
import { useUiLabels } from "./ui-labels-provider";

type DialogChangeEventDetails =
  | DialogPrimitive.Root.ChangeEventDetails
  | DrawerPrimitive.Root.ChangeEventDetails;
type DialogProps<Payload = unknown> = Omit<DialogPrimitive.Root.Props<Payload>, "onOpenChange"> & {
  mobileVariant?: DialogMobileVariant;
  onOpenChange?: (open: boolean, eventDetails: DialogChangeEventDetails) => void;
};

const getDialogPopupState = (state: DrawerPrimitive.Popup.State): DialogPrimitive.Popup.State => ({
  nested: state.nested,
  nestedDialogOpen: state.nestedDrawerOpen,
  open: state.open,
  transitionStatus: state.transitionStatus,
});

const DialogCreateHandle = DialogPrimitive.createHandle;

// Width utilities a desktop dialog carries (`w-[95vw]`, `max-w-lg`, `min-w-*`)
// mean nothing once the same component renders as a bottom sheet. A `cva`
// recipe rather than a string, so style tooling still reads it as classes
// inside the `className` callback below.
const drawerWidthReset = cva("max-sm:w-full max-sm:min-w-0 max-sm:max-w-none");

const Dialog = <Payload,>({
  defaultOpen = false,
  mobileVariant = "drawer",
  onOpenChange,
  open: openProp,
  ...props
}: DialogProps<Payload>) => {
  const mode = useResolvedDialogMode(mobileVariant);
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const openProps = openProp === undefined ? { defaultOpen: uncontrolledOpen } : { open: openProp };

  const handleDialogOpenChange = (
    open: boolean,
    eventDetails: DialogPrimitive.Root.ChangeEventDetails,
  ) => {
    if (openProp === undefined) {
      setUncontrolledOpen(open);
    }

    onOpenChange?.(open, eventDetails);
  };

  const handleDrawerOpenChange = (
    open: boolean,
    eventDetails: DrawerPrimitive.Root.ChangeEventDetails,
  ) => {
    if (openProp === undefined) {
      setUncontrolledOpen(open);
    }

    onOpenChange?.(open, eventDetails);
  };

  return (
    <DialogModeContext.Provider value={mode}>
      {mode === "drawer" ? (
        <DrawerPrimitive.Root
          {...props}
          {...openProps}
          onOpenChange={handleDrawerOpenChange}
          swipeDirection="down"
        />
      ) : (
        <DialogPrimitive.Root {...props} {...openProps} onOpenChange={handleDialogOpenChange} />
      )}
    </DialogModeContext.Provider>
  );
};

const DialogPortal = (props: DialogPrimitive.Portal.Props) => {
  const mode = useDialogMode();

  return mode === "drawer" ? <DrawerPortal {...props} /> : <DialogPrimitive.Portal {...props} />;
};

const DialogTrigger = (props: DialogPrimitive.Trigger.Props) => {
  const mode = useDialogMode();

  return mode === "drawer" ? (
    <DrawerPrimitive.Trigger data-slot="dialog-trigger" {...props} />
  ) : (
    <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />
  );
};

const DialogClose = (props: DialogPrimitive.Close.Props) => {
  const mode = useDialogMode();

  // `data-dismiss` reaches the rendered button (a Button rewrites `data-slot`),
  // so the footer can put this way out at its start.
  return mode === "drawer" ? (
    <DrawerPrimitive.Close data-slot="dialog-close" {...MODAL_DISMISS_ATTRIBUTE} {...props} />
  ) : (
    <DialogPrimitive.Close data-slot="dialog-close" {...MODAL_DISMISS_ATTRIBUTE} {...props} />
  );
};

const DialogBackdrop = ({ className, ...props }: DialogPrimitive.Backdrop.Props) => {
  const mode = useDialogMode();

  if (mode === "drawer") {
    return <DrawerBackdrop className={className} data-slot="dialog-backdrop" {...props} />;
  }

  return (
    <DialogPrimitive.Backdrop
      className={cn(
        "fixed inset-0 z-50 bg-black/32 backdrop-blur-sm transition-all duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0",
        className,
      )}
      data-slot="dialog-backdrop"
      {...props}
    />
  );
};

const DialogViewport = ({ className, ...props }: DialogPrimitive.Viewport.Props) => {
  const mode = useDialogMode();

  if (mode === "drawer") {
    return (
      <DrawerViewport
        className={className}
        data-slot="dialog-viewport"
        position="bottom"
        {...props}
      />
    );
  }

  return (
    <DialogPrimitive.Viewport
      className={cn(
        "fixed inset-0 z-50 grid grid-rows-[1fr_auto_3fr] justify-items-center p-xl",
        className,
      )}
      data-slot="dialog-viewport"
      {...props}
    />
  );
};

const DialogPopup = ({
  className,
  children,
  showCloseButton = true,
  showHandle = true,
  bottomStickOnMobile = true,
  keepMounted = false,
  pinFooter = false,
  render,
  style,
  ...props
}: DialogPrimitive.Popup.Props & {
  showCloseButton?: boolean;
  showHandle?: boolean;
  bottomStickOnMobile?: boolean;
  /**
   * Phone sheet only: the footer stays in view with the keyboard up too, the
   * panel alone scrolling (`DrawerPopup`). The desktop dialog always keeps it.
   */
  pinFooter?: boolean;
  /**
   * Keeps the closed dialog rendered, hidden, so a heavy one opens at once
   * (desktop dialog only; the phone's sheet still mounts on open).
   */
  keepMounted?: boolean;
}) => {
  const mode = useDialogMode();
  const uiLabels = useUiLabels();

  if (mode === "drawer") {
    return (
      <DrawerPopup
        {...props}
        // A bottom sheet always spans the full width: a `w-[95vw]` or
        // `max-w-*` meant for the desktop dialog would otherwise leave it
        // hanging off to one side. The `max-sm:` variants win over the
        // consumer's unprefixed utilities by source order, whatever `cn()`
        // keeps of them.
        className={
          typeof className === "function"
            ? (state) => cn(drawerWidthReset(), className(getDialogPopupState(state)))
            : cn(drawerWidthReset(), className)
        }
        data-slot="dialog-popup"
        position="bottom"
        pinFooter={pinFooter}
        render={
          typeof render === "function"
            ? (renderProps, state) => render(renderProps, getDialogPopupState(state))
            : render
        }
        showCloseButton={showCloseButton}
        showHandle={showHandle}
        style={typeof style === "function" ? (state) => style(getDialogPopupState(state)) : style}
      >
        {children}
      </DrawerPopup>
    );
  }

  return (
    <DialogPortal keepMounted={keepMounted}>
      <DialogBackdrop />
      <DialogViewport
        className={cn(
          bottomStickOnMobile &&
            "max-sm:grid-rows-[1fr_auto] max-sm:p-zero max-sm:pt-[calc(var(--space-xxl)*2)]",
        )}
      >
        <DialogPrimitive.Popup
          className={cn(
            "relative row-start-2 flex max-h-full min-h-0 w-full min-w-0 max-w-lg flex-col",
            "corner-xl edge-s",
            "-translate-y-[calc(1.25rem*var(--nested-dialogs))] scale-[calc(1-0.1*var(--nested-dialogs))] bg-card text-foreground opacity-[calc(1-0.1*var(--nested-dialogs))] shadow-lg/5 transition-[scale,opacity,translate] duration-200 ease-in-out will-change-transform",
            // Back office: the overlay elevation carries the edge, so the border goes.
            "in-[.theme-lagon]:shadow-overlay in-[.theme-lagon]:border-transparent",
            "not-dark:bg-clip-padding",
            "before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-2xl)-1px)] before:shadow-[0_1px_--theme(--color-black/4%)]",
            "data-nested:data-ending-style:translate-y-8 data-nested:data-starting-style:translate-y-8",
            "data-nested-dialog-open:origin-top",
            "data-ending-style:scale-98",
            "data-starting-style:scale-98",
            "data-ending-style:opacity-0",
            "data-starting-style:opacity-0",
            "dark:before:shadow-[0_-1px_--theme(--color-white/6%)]",
            "in-[.theme-lagon]:before:shadow-none dark:in-[.theme-lagon]:before:shadow-none",
            bottomStickOnMobile &&
              "max-sm:max-w-none max-sm:corner-b-zero max-sm:edge-x-none max-sm:edge-t-s max-sm:edge-b-none max-sm:opacity-[calc(1-min(var(--nested-dialogs),1))] max-sm:data-ending-style:translate-y-4 max-sm:data-starting-style:translate-y-4 max-sm:before:hidden max-sm:before:corner-zero",
            className,
          )}
          data-slot="dialog-popup"
          render={render}
          style={style}
          {...props}
        >
          {children}
          {showCloseButton && (
            // An icon-only button says what it does on hover, like every other.
            <Tooltip>
              <TooltipTrigger
                render={
                  <DialogPrimitive.Close
                    aria-label={uiLabels.close}
                    className="absolute end-2 top-2 in-[[data-slot=dialog-popup]:has([data-layout=hero])]:end-(--space-l) in-[[data-slot=dialog-popup]:has([data-layout=hero])]:top-(--space-l)"
                    render={
                      <Button
                        // The bare cross, as on any dialog: a ghost button, grey on hover.
                        // On a hero's sky it rests as a white cross, and its hover
                        // turns it into a white pill with the cross in ink.
                        className={cn(
                          "max-sm:size-11 max-sm:bg-muted max-sm:text-muted-foreground",
                          "in-[[data-slot=dialog-popup]:has([data-layout=hero])]:text-white in-[[data-slot=dialog-popup]:has([data-layout=hero])]:hover:bg-white in-[[data-slot=dialog-popup]:has([data-layout=hero])]:hover:text-pierre-950",
                        )}
                        size="icon"
                        variant="ghost"
                      />
                    }
                  />
                }
              >
                <XIcon />
              </TooltipTrigger>
              <TooltipContent>{uiLabels.close}</TooltipContent>
            </Tooltip>
          )}
        </DialogPrimitive.Popup>
      </DialogViewport>
    </DialogPortal>
  );
};

/**
 * A Matière Ciel (globals.css, Ciels) across the top of a header, for the
 * dialogs that ask the user to settle a situation or cross a milestone:
 * Lagon (`lagon`) for the shop and its rentals, Ambre (`ambre`) for money,
 * Nuit (`nuit`) for the AI. It is a cover, not a backdrop: a band as deep
 * as the middle of the header's picture (the icon tile, an app tile), so the
 * picture sits on its edge and the title and description stay on the plain
 * surface — a sky never sits under running text.
 */
export type DialogSky =
  | "braise"
  | "prune"
  | "jade"
  | "violet"
  | "mousse"
  | "outremer"
  | "bleu"
  | "lagon"
  | "ambre"
  | "terre-cuite"
  | "corail"
  | "grenat"
  | "ardoise"
  | "nuit";

/**
 * How the app draws a header's band. The library only knows the still
 * (`sky sky-ciel-<name>`); an app that can draw a Ciel live passes its own
 * band once, near the root, and every `<DialogHeader sky>` below wears it.
 */
export type DialogSkyBand = React.ComponentType<{ sky: DialogSky; className: string }>;

const DialogSkyBandContext = createContext<DialogSkyBand | null>(null);

const DialogSkyProvider = ({
  band,
  children,
}: {
  band: DialogSkyBand;
  children: React.ReactNode;
}) => <DialogSkyBandContext.Provider value={band}>{children}</DialogSkyBandContext.Provider>;

/* The band ends at the middle of the header's picture (`--sky-band`). A hero
   lays its glass key over the sky, centred both ways. */
const DialogHeaderSky = ({
  sky,
  inset = false,
  children,
}: {
  sky: DialogSky;
  /**
   * A hero's sky as a card of its own inside the dialog: a small margin on
   * three sides and its own corners, concentric with the popup's.
   */
  inset?: boolean;
  children?: React.ReactNode;
}) => {
  const Band = useContext(DialogSkyBandContext);
  return (
    <span
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute -z-10 h-(--sky-band) overflow-hidden",
        inset
          ? "inset-x-(--space-s) top-(--space-s) rounded-[calc(var(--radius-2xl)-var(--space-s))] in-[.theme-lagon]:rounded-[calc(var(--radius-xl)-var(--space-s))]"
          : "inset-x-0 top-0",
      )}
    >
      {Band ? (
        <Band className="absolute inset-0" sky={sky} />
      ) : (
        <span className={cn("sky absolute inset-0", `sky-ciel-${sky}`)} />
      )}
      {children}
    </span>
  );
};

/**
 * The key of a hero header: frosted glass on the sky (a white wash, the sky
 * blurred behind it, a white hairline and the key's soft fall), the glyph in
 * white: a Nucleo UI Fill 18 icon (`@louez/ui/icons/fill`), 36px, twice its
 * 18px grid, so its edges land on whole pixels. 80px with a 16px corner: close to half the sky's height, so the key
 * is the picture, not a badge on it. 64px on short screens, where the sky is
 * 120px.
 */
const DialogHeroKey = ({ children }: { children: React.ReactNode }) => (
  <span
    className={cn(
      "absolute inset-0 m-auto flex size-20 items-center justify-center corner-xl",
      "bg-white/16 text-white shadow-key ring-1 ring-white/32 ring-inset backdrop-blur-md",
      "[&_svg]:size-9",
      "[@media(max-height:700px)]:size-16 [@media(max-height:700px)]:[&_svg]:size-7",
    )}
    data-slot="dialog-hero-key"
  >
    {children}
  </span>
);

/**
 * The tile that opens a dialog asking for one decision (the passkey setup is
 * the reference). A header holding one switches to the centred composition on
 * its own — tile, balanced title, description — so every such dialog shares
 * the same measures; pair it with `<DialogFooter variant="stacked">`.
 * `destructive` is for confirmations that delete, cancel or revoke: those keep
 * no sky, so they never read as good news.
 */
export type DialogIconTone = "primary" | "success" | "warning" | "destructive" | "ai";

/* The tile is an `IconTile` (its tone, its data attributes); the dialog keeps
   its own measures, so `size` is left to it and an empty state can still
   resize the icon with `[&_svg]:size-*`. The classes below are what the
   dialog adds to the tile's soft tone: the hairline's colour and, where the
   dialog's look differs, its own wash or ink. */
const DIALOG_ICON_TILE_TONE: Record<DialogIconTone, NonNullable<IconTileProps["tone"]>> = {
  primary: "primary",
  success: "success",
  warning: "pending",
  destructive: "error",
  ai: "neutral",
};

const DIALOG_ICON_TONE: Record<DialogIconTone, string> = {
  primary: "[--tile-tone:var(--primary)] text-primary in-[.theme-lagon]:text-foreground",
  success: "[--tile-tone:var(--reservation-confirmed)]",
  warning: "[--tile-tone:var(--reservation-pending)] text-reservation-pending",
  destructive:
    "[--tile-tone:var(--destructive)] bg-destructive/10 text-destructive in-[.theme-lagon]:shadow-none",
  ai: "[--tile-tone:oklch(0.5_0.2_350)] bg-[oklch(0.6_0.215_355/12%)] text-[oklch(0.5_0.2_350)] dark:bg-[oklch(0.8_0.14_350/16%)] dark:text-[oklch(0.84_0.12_350)] in-[.theme-lagon]:text-foreground dark:in-[.theme-lagon]:bg-card dark:in-[.theme-lagon]:text-foreground",
};

/* Storefronts keep the tone wash with a hairline of the same tone (only the
   back office sets a sky on a header). In the back office the tile is a white key, the
   way ElevenLabs puts a white pill on a cover: a half-pixel ring and a soft
   neutral lift (`shadow-key`, the `key` look of `IconTile`), the icon in ink
   (or its status colour). The same key sits on a sky band and on a plain
   surface (empty states), so dialogs and empty states share one system. A
   destruction keeps its red wash, flat. `srgb` mixes: a `color-mix` with
   `transparent` in oklch can swing the hue. */
const DIALOG_ICON_HAIRLINE =
  "shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--tile-tone)_14%,transparent)]";
const DIALOG_ICON_KEY =
  "in-[.theme-lagon]:bg-card in-[.theme-lagon]:shadow-key dark:in-[.theme-lagon]:bg-card";

const DialogIcon = ({
  className,
  tone = "primary",
  ...props
}: React.ComponentProps<"div"> & { tone?: DialogIconTone }) => (
  <IconTile
    className={cn(
      "flex size-16 mb-l corner-xl",
      "in-[.theme-lagon]:corner-xl [&_svg]:size-7 [&_svg]:stroke-[1.75]",
      // Short screens (small phones, landscape): a smaller tile leaves the
      // scrolling panel the room between the header and the stacked actions.
      "[@media(max-height:700px)]:mb-xs [@media(max-height:700px)]:size-12 [@media(max-height:700px)]:corner-xl [@media(max-height:700px)]:[&_svg]:size-6",
      DIALOG_ICON_HAIRLINE,
      // A destruction stays a flat red wash in the back office too.
      tone !== "destructive" && DIALOG_ICON_KEY,
      DIALOG_ICON_TONE[tone],
      className,
    )}
    data-slot="dialog-icon"
    render={<div />}
    size={null}
    tone={DIALOG_ICON_TILE_TONE[tone]}
    {...props}
  />
);

const DialogHeader = ({
  className,
  sky,
  layout = "band",
  heroKey,
  heroArt,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  sky?: DialogSky;
  /**
   * `band` (the default): the sky stops at the middle of the `DialogIcon`.
   * `hero`: the sky fills the top of the dialog, edge to edge, with
   * `heroKey` centred on it in a glass key; the title and the description
   * follow on the surface, aligned to the start like the rest of the body.
   * Needs a `sky`.
   */
  layout?: "band" | "hero";
  /** The glyph of the hero's glass key (an icon, a white logo). */
  heroKey?: React.ReactNode;
  /**
   * A picture of its own in place of the glass key (a notification as the
   * phone shows it), centred both ways on the sky.
   */
  heroArt?: React.ReactNode;
}) => {
  const hero = Boolean(sky) && layout === "hero";
  return (
    <div
      className={cn(
        "flex flex-col gap-m p-xxl in-[[data-slot=dialog-popup]:has([data-slot=dialog-panel])]:pb-l max-sm:pb-xl",
        "has-[>[data-slot=dialog-icon]]:items-center has-[>[data-slot=dialog-icon]]:pt-[calc(var(--space-xxl)*4/3)] has-[>[data-slot=dialog-icon]]:text-center",
        "[@media(max-height:700px)]:has-[>[data-slot=dialog-icon]]:pt-xxl",
        // The band's depth follows the top padding: it ends at the middle of
        // a 64px tile (48 + 32), or of a 48px one on short screens (32 + 24).
        // `shrink-0`: `overflow-hidden` drops the header's automatic minimum
        // height, so the panel below (`h-full`) would squash it.
        sky &&
          !hero &&
          "relative isolate shrink-0 overflow-hidden rounded-t-[calc(var(--radius-2xl)-1px)] pt-[calc(var(--space-xxl)*2)] [--sky-band:5rem] in-[.theme-lagon]:corner-t-xl has-[>[data-slot=dialog-icon]]:pt-[calc(var(--space-xxl)*2)] [@media(max-height:700px)]:pt-[calc(var(--space-xxl)*4/3)] [@media(max-height:700px)]:[--sky-band:3.5rem] [@media(max-height:700px)]:has-[>[data-slot=dialog-icon]]:pt-[calc(var(--space-xxl)*4/3)]",
        // A hero: 176px of sky (144px on a phone, 120px on a short screen),
        // then the side padding again above the title.
        hero &&
          "relative isolate shrink-0 overflow-hidden rounded-t-[calc(var(--radius-2xl)-1px)] [--sky-band:11rem] pt-[calc(var(--sky-band)+var(--space-s)+var(--space-xxl))] in-[.theme-lagon]:corner-t-xl max-sm:[--sky-band:9rem] [@media(max-height:700px)]:[--sky-band:7.5rem] [&>[data-slot=dialog-description]]:text-pretty",
        className,
      )}
      data-layout={hero ? "hero" : undefined}
      data-sky={sky}
      data-slot="dialog-header"
      {...props}
    >
      {sky && (
        <DialogHeaderSky sky={sky} inset={hero}>
          {hero && heroKey ? <DialogHeroKey>{heroKey}</DialogHeroKey> : null}
          {hero && heroArt ? (
            <span className="absolute inset-0 flex items-center justify-center px-l">
              {heroArt}
            </span>
          ) : null}
        </DialogHeaderSky>
      )}
      {children}
    </div>
  );
};

/* A confirmation's destructive action is a filled red button, not red ink on
   nothing: the back office's `destructive` look is for a danger among other
   tools (a row's « Supprimer »), not for the answer to a question. Scoped to
   the footer's own buttons; the night fill is the red darkened so its white
   label keeps its contrast. */
const FOOTER_DESTRUCTIVE_FILL = cn(
  "*:data-[variant=destructive]:bg-destructive *:data-[variant=destructive]:text-destructive-foreground",
  "*:data-[variant=destructive]:hover:bg-destructive/90 *:data-[variant=destructive]:active:bg-destructive",
  "dark:*:data-[variant=destructive]:bg-[color-mix(in_oklab,var(--destructive)_72%,black)]",
  "dark:*:data-[variant=destructive]:hover:bg-[color-mix(in_oklab,var(--destructive)_64%,black)]",
  "dark:*:data-[variant=destructive]:active:bg-[color-mix(in_oklab,var(--destructive)_72%,black)]",
);

const DialogFooter = ({
  className,
  variant = "default",
  fillDestructive = false,
  ...props
}: React.ComponentProps<"div"> & {
  /** `stacked`: a confirmation's foot. On a phone the actions stack at full
   * width, main action on top (keep it last in the markup); from `sm` up they
   * sit in one row like any footer, the way out at the start. Its buttons
   * share one height and a destructive action is filled. */
  variant?: "default" | "bare" | "stacked";
  /** Fill a destructive action (set by `AlertDialogFooter`, and by `stacked`). */
  fillDestructive?: boolean;
}) => {
  const mode = useDialogMode();
  // The desktop toolbar band. As a sheet the actions sit on the surface, as
  // native sheets do. The panel reads `data-band` for its bottom padding.
  const band = variant === "default" && mode !== "drawer";

  return (
    <div
      className={cn(
        "flex flex-col-reverse gap-m",
        "px-xl",
        "sm:flex-row sm:justify-end sm:rounded-b-[calc(var(--radius-2xl)-1px)] sm:px-xxl",
        // Mobile actions read as a native bottom sheet: full-width stacked
        // buttons on the same inset as the header, ending just above the home
        // indicator instead of a safe area stacked on top of a padding.
        "max-sm:gap-xs max-sm:px-xxl max-sm:pt-xl max-sm:pb-[max(calc(env(safe-area-inset-bottom,0px)+--spacing(2)),--spacing(6))]",
        // Scrolling above the keyboard, the safe area is covered anyway — a
        // plain padding keeps the end of the scroll from feeling hollow.
        "max-sm:in-data-virtual-keyboard-open:pb-xl!",
        "max-sm:**:data-[slot=button]:h-12 max-sm:**:data-[slot=button]:w-full max-sm:**:data-[slot=button]:corner-l",
        "max-sm:**:data-[slot=button]:text-body-m max-sm:**:data-[slot=button]:font-heavy",
        variant === "default" && (band ? "edge-t-s bg-muted/72 py-l" : "pt-l"),
        // Side by side, the way out goes to the start (`modal-footer.ts`).
        MODAL_FOOTER_DISMISS_START,
        // A confirmation's row: one height for every button, whatever size
        // each caller gave it (a ghost `lg` beside an `xl` action).
        variant === "stacked" &&
          "sm:*:data-[slot=button]:h-10 sm:*:data-[slot=button]:px-xl sm:*:data-[slot=button]:text-body-m sm:*:data-[slot=button]:font-medium",
        (fillDestructive || variant === "stacked") && FOOTER_DESTRUCTIVE_FILL,
        (variant === "bare" || variant === "stacked") &&
          (mode === "drawer"
            ? "in-[[data-slot=dialog-popup]:has([data-slot=dialog-panel])]:pt-l pt-l pb-[calc(env(safe-area-inset-bottom,0px)+--spacing(4))]"
            : "in-[[data-slot=dialog-popup]:has([data-slot=dialog-panel])]:pt-l pt-l pb-xl sm:pt-xl sm:pb-xxl"),
        className,
      )}
      data-band={band || undefined}
      data-slot="dialog-footer"
      {...props}
    />
  );
};

const DialogTitle = ({ className, ...props }: DialogPrimitive.Title.Props) => {
  const mode = useDialogMode();
  const titleClassName = cn(
    "font-heavy text-body-xl leading-none",
    "in-[[data-slot=dialog-header]:has(>[data-slot=dialog-icon])]:text-balance",
    "[@media(max-height:700px)]:in-[[data-slot=dialog-header]:has(>[data-slot=dialog-icon])]:text-body-l",
    className,
  );

  return mode === "drawer" ? (
    <DrawerPrimitive.Title className={titleClassName} data-slot="dialog-title" {...props} />
  ) : (
    <DialogPrimitive.Title className={titleClassName} data-slot="dialog-title" {...props} />
  );
};

const DialogDescription = ({ className, ...props }: DialogPrimitive.Description.Props) => {
  const mode = useDialogMode();
  const descriptionClassName = cn(
    "text-muted-foreground text-body-m",
    "in-[[data-slot=dialog-header]:has(>[data-slot=dialog-icon])]:text-pretty",
    className,
  );

  return mode === "drawer" ? (
    <DrawerPrimitive.Description
      className={descriptionClassName}
      data-slot="dialog-description"
      {...props}
    />
  ) : (
    <DialogPrimitive.Description
      className={descriptionClassName}
      data-slot="dialog-description"
      {...props}
    />
  );
};

const DialogPanel = ({
  className,
  scrollFade = true,
  ...props
}: React.ComponentProps<"div"> & { scrollFade?: boolean }) => {
  const mode = useDialogMode();
  const keyboardOpen = useDrawerKeyboardOpen();
  const useKeyboardLayout = mode === "drawer" && keyboardOpen;

  return (
    <ScrollArea
      className={cn(mode === "drawer" && "touch-auto", useKeyboardLayout && "!contents")}
      scrollFade={!useKeyboardLayout && scrollFade}
      scrollbarClassName={cn(useKeyboardLayout && "!hidden")}
      viewportClassName={cn(useKeyboardLayout && "!contents !mask-none")}
    >
      <div
        className={cn(
          "p-xxl in-[[data-slot=dialog-popup]:has([data-slot=dialog-header])]:pt-xs",
          // The last line keeps 24px (the side padding) above the footer:
          // the full padding over a band, 8px over bare actions, whose own
          // top padding (16px) makes up the rest.
          "in-[[data-slot=dialog-popup]:has([data-slot=dialog-footer]:not([data-band]))]:pb-m",
          className,
        )}
        data-slot="dialog-panel"
        {...props}
      />
    </ScrollArea>
  );
};

export {
  DialogCreateHandle,
  Dialog,
  DialogTrigger,
  DialogPortal,
  DialogClose,
  DialogBackdrop,
  DialogBackdrop as DialogOverlay,
  DialogPopup,
  DialogPopup as DialogContent,
  DialogHeader,
  DialogIcon,
  DialogSkyProvider,
  DialogFooter,
  DialogTitle,
  DialogDescription,
  DialogPanel,
  DialogViewport,
};

"use client";

import { useControlsDisabled } from "./disabled-controls-provider";

import { Children, Fragment, type ReactElement, type ReactNode, isValidElement } from "react";

import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { type VariantProps, cva } from "class-variance-authority";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";

import { AnimatedIconSwap } from "@louez/ui/components/animated-icon-swap";
import { Spinner } from "@louez/ui/components/spinner";
import { cn } from "@louez/ui/lib/utils";

const buttonVariants = cva(
  [
    // structure & layout
    "group/button relative inline-flex shrink-0 items-center justify-center corner-m",
    // cursor & interaction
    "cursor-pointer select-none",
    // border & background
    "edge-s bg-clip-padding",
    // typography
    "text-body-s font-medium whitespace-nowrap",
    // transitions — no padding: the only place a button's padding changes is
    // the sidebar collapsing to icon mode, which is meant to be instant.
    "transition-[color,background-color,border-color,box-shadow,opacity,scale] duration-150 ease-lagon",
    // outline / ring (focus)
    "focus-visible:border-ring focus-visible:ring-ring/50 outline-none focus-visible:ring-1",
    // state: disabled
    "disabled:pointer-events-none disabled:opacity-50",
    // state: aria-invalid
    "aria-invalid:border-destructive aria-invalid:ring-destructive/20 aria-invalid:ring-1",
    "dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40",
    // nested icon svg
    "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
    // active state (for unpopuped button): a short press, the click answered
    // where it happened. `scale` rather than a 1px drop, which read as a glitch.
    "motion-safe:active:not-aria-[haspopup]:scale-[0.98]",
    // Back office (`.theme-lagon`): every button is a pill with a 500 label,
    // flat (no sheen, no tinted shadow). Scoped so storefront buttons keep
    // the tenant's own look.
    "in-[.theme-lagon]:corner-full in-[.theme-lagon]:font-medium",
    // Focus: a crisp Outremer ring set 2px off the button, so it shows on the
    // ink button as well as on white.
    "in-[.theme-lagon]:focus-visible:ring-2 in-[.theme-lagon]:focus-visible:ring-ring in-[.theme-lagon]:focus-visible:ring-offset-2 in-[.theme-lagon]:focus-visible:ring-offset-background",
    // No border box: the ring (or the hairline shadow) is the only stroke.
    "in-[.theme-lagon]:edge-none in-[.theme-lagon]:bg-clip-border",
  ],
  {
    variants: {
      variant: {
        default: [
          "border-transparent bg-primary text-primary-foreground shadow-[inset_0_1px_0_--theme(--color-white/22%)] hover:bg-primary/90 [a]:hover:bg-primary/90",
          // Back office: the main action is ink, flat. Hover lifts it a step.
          "in-[.theme-lagon]:bg-primary in-[.theme-lagon]:text-primary-foreground in-[.theme-lagon]:shadow-none in-[.theme-lagon]:hover:bg-primary-hover in-[.theme-lagon]:[a]:hover:bg-primary-hover in-[.theme-lagon]:active:bg-primary",
        ],
        outline: [
          "border-border bg-background hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:border-input dark:bg-input/30 dark:hover:bg-input/50",
          // Back office: the white pill — a half-pixel ring and a breath of
          // shadow, darker on hover, the press sinks to stone.
          "in-[.theme-lagon]:bg-card in-[.theme-lagon]:shadow-hairline in-[.theme-lagon]:hover:bg-card in-[.theme-lagon]:hover:shadow-hairline-hover in-[.theme-lagon]:aria-expanded:bg-card in-[.theme-lagon]:aria-expanded:shadow-hairline-hover in-[.theme-lagon]:active:bg-muted in-[.theme-lagon]:dark:bg-input/30 in-[.theme-lagon]:dark:hover:bg-input/50",
        ],
        secondary: [
          "border-transparent bg-muted text-foreground hover:bg-muted/80 aria-expanded:bg-muted aria-expanded:text-foreground",
          // Back office: a stone pill, one step darker on hover.
          "in-[.theme-lagon]:hover:bg-well-hover in-[.theme-lagon]:aria-expanded:bg-well-hover",
        ],
        tertiary:
          "group border-transparent bg-muted text-muted-foreground aria-expanded:bg-muted aria-expanded:text-muted-foreground hover:bg-well-hover hover:text-foreground",
        ghost: [
          "border-transparent hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:hover:bg-muted/50",
          // Back office: stone on hover, a step deeper on press. The ink stays
          // neutral — ghost also dresses icon buttons, which must not turn blue.
          "in-[.theme-lagon]:hover:bg-accent in-[.theme-lagon]:aria-expanded:bg-accent in-[.theme-lagon]:active:bg-well-hover",
        ],
        destructive: [
          "border-transparent bg-destructive/10 text-destructive hover:bg-destructive/20 focus-visible:border-destructive/40 focus-visible:ring-destructive/20 dark:bg-destructive/20 dark:hover:bg-destructive/30 dark:focus-visible:ring-destructive/40",
          // Back office danger: red ink on nothing at rest, the red wash on hover.
          "in-[.theme-lagon]:bg-transparent in-[.theme-lagon]:hover:bg-destructive/10 in-[.theme-lagon]:dark:bg-transparent in-[.theme-lagon]:dark:hover:bg-destructive/20",
        ],
        link: "border-transparent text-primary underline-offset-4 hover:underline",
        // A quiet text link (« Annuler », « Voir tout »): muted ink, the
        // foreground and an underline on hover.
        "link-muted":
          "border-transparent text-muted-foreground underline-offset-4 hover:text-foreground hover:underline",
        // Red ink on nothing at rest, the red wash on hover: the back office's
        // danger look, in every scope.
        "destructive-ghost":
          "border-transparent bg-transparent text-destructive hover:bg-destructive/10 focus-visible:ring-destructive/20 dark:hover:bg-destructive/20",
        // A light pill on an ink (inverse) surface.
        inverse:
          "border-transparent bg-inverse-foreground text-inverse hover:bg-inverse-foreground/90",
        // A button sitting on a photo: a frosted page-coloured pill, lifted.
        overlay:
          "border-transparent bg-background/80 text-foreground shadow-raised backdrop-blur-sm hover:bg-background",
      },
      size: {
        // Back office heights: 32 (sm), 36 (default, the fields' height too),
        // 40 (lg), 44 (xl). Icons inset a little less than the label.
        default:
          "h-9 gap-s px-l data-[icon-end=true]:pe-m data-[icon-start=true]:ps-m in-[.theme-lagon]:gap-m in-[.theme-lagon]:px-xl in-[.theme-lagon]:text-body-m in-[.theme-lagon]:data-[icon-end=true]:pe-l in-[.theme-lagon]:data-[icon-start=true]:ps-l",
        xs: "h-7 gap-xs px-m text-body-s data-[icon-end=true]:pe-s data-[icon-start=true]:ps-s [&_svg:not([class*='size-'])]:size-3",
        sm: "h-8 gap-xs px-l data-[icon-end=true]:pe-s data-[icon-start=true]:ps-s [&_svg:not([class*='size-'])]:size-3.5 in-[.theme-lagon]:gap-s in-[.theme-lagon]:px-xl in-[.theme-lagon]:text-body-s in-[.theme-lagon]:data-[icon-start=true]:ps-l in-[.theme-lagon]:data-[icon-end=true]:pe-l",
        lg: "h-10 gap-s px-l data-[icon-end=true]:pe-l data-[icon-start=true]:ps-l in-[.theme-lagon]:gap-m in-[.theme-lagon]:px-xxl in-[.theme-lagon]:text-body-m",
        xl: "h-12 gap-m px-xl text-body-m font-heavy data-[icon-end=true]:pe-xl data-[icon-start=true]:ps-xl [&_svg:not([class*='size-'])]:size-5 in-[.theme-lagon]:h-11 in-[.theme-lagon]:px-xxl in-[.theme-lagon]:text-body-l in-[.theme-lagon]:font-medium in-[.theme-lagon]:[&_svg:not([class*='size-'])]:size-4.5",
        icon: "size-9 corner-m in-[.theme-lagon]:corner-full",
        "icon-xs":
          "size-7 corner-m [&_svg:not([class*='size-'])]:size-3 in-[.theme-lagon]:corner-full",
        "icon-sm": "size-8 corner-m in-[.theme-lagon]:corner-full",
        "icon-lg": "size-11 corner-m in-[.theme-lagon]:size-10 in-[.theme-lagon]:corner-full",
        "icon-xl":
          "size-12 corner-m [&_svg:not([class*='size-'])]:size-5 in-[.theme-lagon]:size-11 in-[.theme-lagon]:corner-full",
        // A text link inside a sentence or a row: no box, the label's own
        // height, no inset.
        inline:
          "h-auto gap-xs p-zero in-[.theme-lagon]:h-auto in-[.theme-lagon]:px-zero in-[.theme-lagon]:text-body-m",
        // A floating action button: a 56px round icon button over the page.
        // The twin keeps its lift against the back office's flat variants.
        fab: "size-14 corner-full p-zero shadow-overlay [&_svg:not([class*='size-'])]:size-6 in-[.theme-lagon]:shadow-overlay",
      },
      // Touch targets: on a coarse pointer, a button grows to 44px (`true`) or
      // 48px (`lg`). Nothing changes under a mouse. The classes live in the
      // compound variants below, per size group.
      touch: {
        true: "",
        lg: "",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
    compoundVariants: [
      {
        touch: true,
        size: ["xs", "sm", "default", "lg"],
        className: "pointer-coarse:h-11",
      },
      {
        touch: "lg",
        size: ["xs", "sm", "default", "lg"],
        className: "pointer-coarse:h-12",
      },
      // icon-xl is already 48px (44px in the back office): `true` leaves it.
      {
        touch: true,
        size: ["icon", "icon-xs", "icon-sm"],
        className: "pointer-coarse:size-11",
      },
      // The back office's icon-lg is 40px: the twin outranks its Lagon size.
      {
        touch: true,
        size: "icon-lg",
        className: "pointer-coarse:size-11 in-[.theme-lagon]:pointer-coarse:size-11",
      },
      {
        touch: "lg",
        size: ["icon", "icon-xs", "icon-sm"],
        className: "pointer-coarse:size-12",
      },
      {
        touch: "lg",
        size: ["icon-lg", "icon-xl"],
        className: "pointer-coarse:size-12 in-[.theme-lagon]:pointer-coarse:size-12",
      },
      {
        size: ["icon", "icon-xs", "icon-sm", "icon-lg", "icon-xl", "fab"],
        className:
          "**:data-[slot=icon]:motion-safe:transition-transform **:data-[slot=icon]:motion-safe:duration-200 **:data-[slot=icon]:motion-safe:ease-[cubic-bezier(0.34,1.4,0.64,1)] **:data-[slot=icon]:motion-safe:group-hover/button:scale-105 **:data-[slot=icon]:motion-safe:group-focus-visible/button:scale-105 **:data-[slot=icon]:motion-safe:group-active/button:scale-95",
      },
    ],
  },
);

type IconElement = ReactElement<{ "data-slot"?: string; className?: string }>;

function isIconElement(child: ReactNode): child is IconElement {
  return isValidElement(child) && (child.props as { "data-slot"?: string })["data-slot"] === "icon";
}

// Children.forEach does not traverse into Fragments: `<>…</>` arrives as a
// single Fragment element, so its content must be flattened before scanning.
function flattenChildren(children: ReactNode): ReactNode[] {
  const flattened: ReactNode[] = [];

  Children.forEach(children, (child) => {
    if (isValidElement<{ children?: ReactNode }>(child) && child.type === Fragment) {
      flattened.push(...flattenChildren(child.props.children));
      return;
    }

    flattened.push(child);
  });

  return flattened;
}

function splitChildren(children: ReactNode): {
  endIcon: IconElement | null;
  label: ReactNode[];
  startIcon: IconElement | null;
} {
  const label: ReactNode[] = [];
  let startIcon: IconElement | null = null;
  let endIcon: IconElement | null = null;

  for (const child of flattenChildren(children)) {
    if (isIconElement(child)) {
      // An icon before any content leads the label; one after it trails.
      if (startIcon === null && label.length === 0) {
        startIcon = child;
        continue;
      }
      if (endIcon === null) {
        endIcon = child;
        continue;
      }
    }

    label.push(child);
  }

  return { endIcon, label, startIcon };
}

const slotTransition = { type: "spring", duration: 0.3, bounce: 0 } as const;

type ButtonProps = ButtonPrimitive.Props &
  VariantProps<typeof buttonVariants> & {
    isPending?: boolean;
    /** Replaces the label while `isPending` is true. */
    pendingContent?: ReactNode;
    pendingDisables?: boolean;
  };

function Button({
  className,
  variant = "default",
  size = "default",
  touch,
  isPending = false,
  pendingContent,
  pendingDisables = true,
  disabled,
  children,
  nativeButton,
  render,
  ...props
}: ButtonProps) {
  const controlsDisabled = useControlsDisabled();
  const shouldReduceMotion = useReducedMotion();
  const usesNativeButton = nativeButton ?? render === undefined;

  const isIconOnly = size === "fab" || (size?.startsWith("icon") ?? false);
  const { endIcon, label, startIcon } = splitChildren(children);
  const hasIcon = startIcon !== null || endIcon !== null;
  const hasBothIcons = startIcon !== null && endIcon !== null;

  const iconClassName = startIcon?.props.className ?? endIcon?.props.className;

  // The spinner always lives at the inline start (left in LTR, right in RTL);
  // an inline-end icon slides away while pending.
  const startSlot =
    isPending || startIcon ? (
      <AnimatedIconSwap
        activeKey={isPending ? "pending" : "idle"}
        className={iconClassName}
        data-icon="inline-start"
      >
        {isPending ? <Spinner data-slot="icon" className={iconClassName} /> : startIcon}
      </AnimatedIconSwap>
    ) : null;

  const endSlot =
    endIcon && (!isPending || hasBothIcons) ? (
      <AnimatedIconSwap activeKey="idle" className={endIcon.props.className} data-icon="inline-end">
        {endIcon}
      </AnimatedIconSwap>
    ) : null;

  // Icon-only buttons without a slotted icon show just the spinner while pending.
  const hidesLabel = isPending && isIconOnly && !hasIcon;
  const idleLabel = hasIcon ? label : children;
  const content = hidesLabel
    ? null
    : isPending && pendingContent != null
      ? pendingContent
      : idleLabel;
  const hasLabel = Array.isArray(content) ? content.length > 0 : content != null;
  const hidden = (x: number) => (shouldReduceMotion ? { opacity: 0 } : { opacity: 0, x });

  return (
    <ButtonPrimitive
      data-icon-start={startSlot ? true : undefined}
      data-icon-end={endSlot ? true : undefined}
      aria-busy={isPending || undefined}
      disabled={controlsDisabled || disabled || (isPending && pendingDisables)}
      className={cn(buttonVariants({ variant, size, touch, className }))}
      nativeButton={usesNativeButton}
      render={render}
      {...props}
      // Which touch size the button takes on a coarse pointer, if any.
      data-touch={touch === true ? "true" : touch || undefined}
      // Lets CSS tell a link-styled button from a pill.
      data-variant={variant ?? "default"}
      // Last so it survives: a Base UI part rendered as a Button (`render={<Button />}`)
      // passes its own `data-slot` down, which would otherwise shadow this one and
      // make every `[data-slot=button]` rule silently skip that button.
      data-slot="button"
    >
      <AnimatePresence initial={false} mode="popLayout">
        {startSlot ? (
          <motion.span
            key="start"
            initial={hidden(-6)}
            animate={{ opacity: 1, x: 0 }}
            exit={hidden(-6)}
            transition={slotTransition}
            className="flex items-center"
          >
            {startSlot}
          </motion.span>
        ) : null}
        {hasLabel ? (
          <motion.span
            key="label"
            transition={slotTransition}
            className="flex items-center gap-[inherit]"
          >
            {content}
          </motion.span>
        ) : null}
        {endSlot ? (
          <motion.span
            key="end"
            initial={hidden(6)}
            animate={{ opacity: 1, x: 0 }}
            exit={hidden(6)}
            transition={slotTransition}
            className="flex items-center"
          >
            {endSlot}
          </motion.span>
        ) : null}
      </AnimatePresence>
    </ButtonPrimitive>
  );
}

export { Button, buttonVariants, type ButtonProps };

"use client";

import { type ComponentProps, createContext, useContext } from "react";

import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva } from "class-variance-authority";

import { Separator } from "@louez/ui/components/separator";
import { cn } from "@louez/utils";

type ActionBarPlacement = "sticky" | "fixed" | "floating";
type ActionBarTone = "default" | "inverse";
type ActionBarDesktop = "visible" | "static" | "hidden";

/** The edge-to-edge bar (sticky and fixed): a hairline on top, clear of the home indicator. */
const EDGE_BAR = [
  "z-30 flex items-center gap-l edge-t-s px-xl pt-l sm:px-xxl",
  "pb-[calc(env(safe-area-inset-bottom,0px)+var(--space-l))]",
];

/**
 * The bar itself, or for `floating` the band that carries the pill: it holds
 * the viewport edge (above `--action-bar-offset`, a tab bar's height) and
 * slides down out of sight when closed.
 */
const actionBarVariants = cva("", {
  defaultVariants: { placement: "sticky", tone: "default", desktop: "visible", open: true },
  variants: {
    placement: {
      sticky: [...EDGE_BAR, "sticky bottom-0"],
      fixed: [...EDGE_BAR, "fixed inset-x-0 bottom-(--action-bar-offset,0px)"],
      floating: [
        "pointer-events-none fixed inset-x-0 bottom-(--action-bar-offset,0px) z-40 flex justify-center",
        "px-l pb-[max(var(--space-l),env(safe-area-inset-bottom))] sm:px-xl sm:pb-xxl",
        "transition-[translate,opacity,visibility] duration-300 ease-lagon",
      ],
    },
    tone: {
      default: "",
      inverse: "",
    },
    desktop: {
      visible: "",
      static: "lg:static lg:mx-zero lg:edge-none lg:bg-transparent lg:p-zero",
      hidden: "lg:hidden",
    },
    open: {
      true: "",
      false: "",
    },
  },
  compoundVariants: [
    { placement: ["sticky", "fixed"], tone: "default", className: "bg-background" },
    {
      placement: ["sticky", "fixed"],
      tone: "inverse",
      className: "bg-primary text-primary-foreground",
    },
    // An edge bar that is closed is gone; a floating one stays mounted and
    // slides away, so it can slide back.
    { placement: ["sticky", "fixed"], open: false, className: "hidden" },
    { placement: "floating", open: true, className: "translate-y-0 opacity-100" },
    // `invisible` once it has slid away (visibility waits for the end of the
    // transition): the pill keeps `pointer-events-auto`, and a merely
    // transparent pill would still catch taps and keyboard focus over the
    // page's last rows.
    { placement: "floating", open: false, className: "invisible translate-y-8 opacity-0" },
  ],
});

/**
 * The floating pill: full width with the status on its own line on phones, a
 * pill from `sm`. One inset on every side, so its small buttons sit in it
 * concentric (their full round inside its full round); the status text takes
 * its own room from the left edge (`ActionBarStatus`).
 */
const actionBarPanelVariants = cva(
  [
    "pointer-events-auto relative flex w-full flex-col gap-l corner-xl p-l shadow-overlay",
    "sm:w-auto sm:flex-row sm:items-center sm:gap-l sm:corner-full sm:p-s",
  ],
  {
    defaultVariants: { tone: "default" },
    variants: {
      tone: {
        default: "bg-card text-foreground",
        inverse: "bg-primary/90 text-primary-foreground backdrop-blur-xl",
      },
    },
  },
);

interface ActionBarContextValue {
  placement: ActionBarPlacement;
  tone: ActionBarTone;
}

const ActionBarContext = createContext<ActionBarContextValue>({
  placement: "sticky",
  tone: "default",
});

interface ActionBarProps extends useRender.ComponentProps<"div"> {
  /**
   * `sticky` lands at the end of its column (no spacer needed, but only for a
   * column that runs to the end of the page). `fixed` holds the viewport edge;
   * the page owes it its height back. `floating` is a pill above the content,
   * paired with an `ActionBarSpacer`.
   */
  placement?: ActionBarPlacement;
  /** Floating bars slide in and out; edge bars disappear when closed. */
  open?: boolean;
  /** `inverse`: the bar takes the primary colour (ink in the back office). */
  tone?: ActionBarTone;
  /**
   * At `lg` and up: `static` drops the bar back into the flow (a form's
   * submit row), `hidden` removes it (a desktop panel already holds the
   * button).
   */
  desktop?: ActionBarDesktop;
}

/**
 * The bottom action bar: an edge-to-edge bar (`sticky`, `fixed`) or a
 * floating pill (`floating`). `className` and `render` reach the outer
 * element, which for a floating bar is the band around the pill. A floating
 * bar stays mounted while closed (it is only moved out of sight): the caller
 * sets `role` and `aria-live` when it announces something.
 */
function ActionBar({
  placement = "sticky",
  open = true,
  tone = "default",
  desktop = "visible",
  className,
  render,
  ref,
  children,
  ...props
}: ActionBarProps) {
  const defaultProps = {
    className: cn(actionBarVariants({ placement, tone, desktop, open }), className),
    "data-slot": "action-bar",
    "data-placement": placement,
    "data-tone": tone,
    // Presence attributes, as Base UI's popups: `data-open:` and
    // `data-closed:` utilities (and Graphical's slot rules) can key off them.
    "data-open": open ? "" : undefined,
    "data-closed": open ? undefined : "",
    children:
      placement === "floating" ? (
        <div className={actionBarPanelVariants({ tone })} data-slot="action-bar-panel">
          {children}
        </div>
      ) : (
        children
      ),
  };

  const element = useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    ref,
    render,
  });

  return (
    <ActionBarContext.Provider value={{ placement, tone }}>{element}</ActionBarContext.Provider>
  );
}

function ActionBarStatus({ className, render, ...props }: useRender.ComponentProps<"div">) {
  const { placement, tone } = useContext(ActionBarContext);
  const defaultProps = {
    className: cn(
      "flex items-center gap-m text-body-m",
      // In the pill, the text starts where a button's label would.
      placement === "floating" && "sm:ps-l",
      tone === "inverse" && "text-primary-foreground/80",
      className,
    ),
    "data-slot": "action-bar-status",
  };

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

function ActionBarActions({ className, render, ...props }: useRender.ComponentProps<"div">) {
  const { placement } = useContext(ActionBarContext);
  const defaultProps = {
    className: cn(
      placement === "floating"
        ? "grid grid-cols-2 gap-m sm:flex sm:items-center"
        : "flex flex-1 items-center justify-end gap-m",
      className,
    ),
    "data-slot": "action-bar-actions",
  };

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

function ActionBarSeparator({ className, ...props }: ComponentProps<typeof Separator>) {
  const { tone } = useContext(ActionBarContext);
  return (
    <Separator
      orientation="vertical"
      className={cn(
        "hidden h-4 sm:block",
        tone === "inverse" && "bg-primary-foreground/20",
        className,
      )}
      data-slot="action-bar-separator"
      {...props}
    />
  );
}

interface ActionBarSpacerProps extends ComponentProps<"div"> {
  /** Off while the floating bar is closed, or when the form is not the end of the page. */
  active?: boolean;
}

/** Room under the content so a floating bar never covers its last line. */
function ActionBarSpacer({ active = true, className, ...props }: ActionBarSpacerProps) {
  if (!active) return null;
  return (
    <div
      aria-hidden
      className={cn("h-32 sm:h-20", className)}
      data-slot="action-bar-spacer"
      {...props}
    />
  );
}

export {
  ActionBar,
  ActionBarStatus,
  ActionBarActions,
  ActionBarSeparator,
  ActionBarSpacer,
  actionBarVariants,
  actionBarPanelVariants,
  type ActionBarProps,
};

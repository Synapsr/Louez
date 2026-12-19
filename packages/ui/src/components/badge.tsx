"use client";

import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@louez/utils";

const badgeVariants = cva(
  "relative inline-flex shrink-0 items-center justify-center gap-xs whitespace-nowrap corner-m edge-s border-transparent font-medium outline-none transition-shadow focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-64 [&_svg:not([class*='opacity-'])]:opacity-80 [&_svg:not([class*='size-'])]:size-3.5 sm:[&_svg:not([class*='size-'])]:size-3 [&_svg]:pointer-events-none [&_svg]:shrink-0 [button,a&]:cursor-pointer [button,a&]:pointer-coarse:after:absolute [button,a&]:pointer-coarse:after:size-full [button,a&]:pointer-coarse:after:min-h-11 [button,a&]:pointer-coarse:after:min-w-11",
  {
    defaultVariants: {
      size: "default",
      variant: "progress",
    },
    variants: {
      /** With `size="count"`: an 8px dot, its label kept for screen readers. */
      dot: {
        true: "",
      },
      size: {
        default: "min-w-5.5 px-xs py-xxs text-body-m sm:min-w-4.5 sm:text-body-s corner-s",
        lg: "min-w-6.5 px-m py-s  text-body-l sm:min-w-5.5 sm:text-body-m",
        sm: "h-5 min-w-5 rounded-[calc(var(--radius-sm)-2px)] px-[calc(var(--spacing)*1-1px)] text-body-s sm:h-4 sm:min-w-4 sm:text-body-xs",
        // A tag on a dense row (16px tall at every width).
        xs: "h-4 min-w-4 gap-xxs px-xs text-body-xs corner-s [&_svg:not([class*='size-'])]:size-2.5 sm:[&_svg:not([class*='size-'])]:size-2.5",
        // A counter (unread, items in a cart): a round 18px figure.
        count:
          "h-4.5 min-w-4.5 justify-center corner-full px-xs text-body-xs font-medium tabular-nums leading-none",
      },
      variant: {
        default: "bg-primary text-primary-foreground [button,a&]:hover:bg-primary/90",
        destructive: "bg-destructive text-white [button,a&]:hover:bg-destructive/90",
        error: "bg-destructive/8 text-destructive dark:bg-destructive/16",
        info: "bg-info/8 text-info dark:bg-info/16",
        outline:
          "border-input bg-background text-foreground dark:bg-input/32 [button,a&]:hover:bg-accent/50 dark:[button,a&]:hover:bg-input/48",
        pending: "bg-reservation-pending-soft text-reservation-pending-text font-heavy",
        progress: "bg-reservation-ongoing-soft text-reservation-ongoing-text font-heavy",
        // Discounts and offers: a strong neutral pill, distinct from the
        // status hues and safe on top of any tenant primary colour.
        promo: "bg-foreground text-background font-heavy",
        secondary: "bg-muted text-foreground [button,a&]:hover:bg-muted/90",
        submitted: "bg-reservation-quote-soft text-reservation-quote-text font-heavy",
        review: "bg-warning/10 text-warning-ink font-heavy",
        success: "bg-reservation-confirmed-soft text-reservation-confirmed-text font-heavy",
        tertiary: "bg-muted text-muted-foreground font-heavy",
        warning: "bg-warning/10 text-warning-ink font-heavy",
        failed: "bg-reservation-rejected-soft text-reservation-rejected-text font-heavy",
        expired: "bg-muted text-muted-foreground font-heavy",
        // A pill laid on a photo or a map: the page's surface, lifted.
        overlay:
          "bg-background/95 text-foreground shadow-raised backdrop-blur-sm dark:bg-background/95",
        // A counter that asks to be seen (unread, new).
        notification: "bg-info text-info-foreground",
      },
    },
    // After the sizes, so the dot's measures win the merge.
    compoundVariants: [{ dot: true, className: "size-2 min-w-0 p-zero" }],
  },
);

interface BadgeProps extends useRender.ComponentProps<"span"> {
  variant?: VariantProps<typeof badgeVariants>["variant"];
  size?: VariantProps<typeof badgeVariants>["size"];
  /** With `size="count"`: shows an 8px dot, the children read only by screen readers. */
  dot?: boolean;
}

/**
 * The state a status variant stands for. In the back office a status badge
 * is a stone pill with a dot of the state's colour (globals.css, « Status
 * colours »); alerts (`warning`, `error`) and the rest keep their own look.
 */
const BADGE_STATUS: Partial<Record<NonNullable<BadgeProps["variant"]>, string>> = {
  pending: "pending",
  review: "pending",
  submitted: "quote",
  success: "confirmed",
  progress: "ongoing",
  expired: "done",
  failed: "cancelled",
};

/**
 * The badge's tone in the back office: one shape for all (globals.css,
 * « Badges »), three readings. A status (stone, a dot), a fact (stone, its
 * icon), something to do (an alert's wash and icon).
 */
const BADGE_TONE: Partial<Record<NonNullable<BadgeProps["variant"]>, string>> = {
  error: "alert",
  info: "fact",
  outline: "fact",
  secondary: "fact",
  tertiary: "fact",
  warning: "alert",
  // Neither a status nor a fact: the back-office pill and dot rules leave
  // them alone.
  overlay: "overlay",
  notification: "count",
};

const Badge = ({ className, variant, size, dot, render, children, ...props }: BadgeProps) => {
  const defaultProps = {
    className: cn(badgeVariants({ className, dot, size, variant })),
    children: dot ? <span className="sr-only">{children}</span> : children,
    "data-slot": "badge",
    // Kept when a trigger (a tooltip's) takes over `data-slot`.
    "data-badge": "",
    "data-size": size ?? "default",
    "data-dot": dot ? "" : undefined,
    // Only an explicit status: a bare badge keeps its default look.
    "data-status": variant ? BADGE_STATUS[variant] : undefined,
    "data-tone": variant ? (BADGE_STATUS[variant] ? "status" : BADGE_TONE[variant]) : undefined,
  };

  return useRender({
    defaultTagName: "span",
    props: mergeProps<"span">(defaultProps, props),
    render,
  });
};

export { Badge, badgeVariants };

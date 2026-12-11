"use client";

import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@louez/utils";

/**
 * A card's slots pad themselves with `--card-padding`, which the card sets.
 *
 * It goes through a variable on purpose — a slot's padding stays a *single*
 * `p-*` utility, so a consumer passing `p-0` or `p-4` to a slot still
 * overrides it cleanly through `cn()`. A `max-sm:p-4` there would survive
 * those overrides instead.
 */
const CARD_PADDING = "p-(--card-padding)";

const cardVariants = cva(
  [
    "relative flex flex-col",
    "corner-xl",
    "bg-card text-foreground",
    "not-dark:bg-clip-padding",
    // The padding the slots read. It stands on a second variable so a
    // consumer's `[--card-padding:…]` replaces it at every width (`cn()`
    // drops this one), where a `sm:` default would have outlived it.
    "[--card-padding:var(--card-padding-default)]",
  ],
  {
    defaultVariants: {
      density: "default",
      variant: "default",
    },
    variants: {
      variant: {
        // No border box: the card is drawn by `shadow-card` in every scope.
        // The back-office twin keeps that edge when a consumer resets the
        // storefront one. A consumer that wants a stroke passes one
        // (`edge-s border-success/40`).
        default: [
          "shadow-card",
          "in-[.theme-lagon]:shadow-card",
        ],
        // The white surface with no outline, for a card on a card.
        flat: "shadow-none in-[.theme-lagon]:shadow-none",
        // The grey well: one token for every sub-panel.
        inset: "bg-muted shadow-none in-[.theme-lagon]:shadow-none",
        // The lifted shell, in every scope (the storefront's `bg-card shadow-card`).
        raised: "shadow-card",
      },
      density: {
        // Tighter on phones: a card sits inside the page's own `px-4`
        // gutter, so 24px per side eats a sixth of a 390px viewport.
        default: "[--card-padding-default:--spacing(4)] sm:[--card-padding-default:--spacing(6)]",
        compact: "[--card-padding-default:--spacing(4)]",
      },
    },
  },
);

type CardProps = useRender.ComponentProps<"div"> & VariantProps<typeof cardVariants>;

function Card({ className, density, render, variant, ...props }: CardProps) {
  const defaultProps = {
    // `null` falls back to the defaults (cva would drop the classes, and a
    // card with no density has no padding at all).
    className: cn(
      cardVariants({ density: density ?? undefined, variant: variant ?? undefined }),
      className,
    ),
    "data-density": density ?? "default",
    "data-slot": "card",
    "data-variant": variant ?? "default",
  };

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

function CardFrame({ className, render, ...props }: useRender.ComponentProps<"div">) {
  const defaultProps = {
    className: cn(
      "flex flex-col relative",
      "corner-xl edge-s",
      // The border carries the edge: no drop shadow on top of it.
      "bg-card text-foreground shadow-none",
      "before:bg-muted/72",
      "not-dark:bg-clip-padding",
      "before:pointer-events-none before:absolute before:inset-0 before:rounded-[calc(var(--radius-2xl)-1px)] before:shadow-[0_1px_--theme(--color-black/4%)]",
      "dark:before:shadow-[0_-1px_--theme(--color-white/6%)]",
      "*:data-[slot=card]:-m-px *:not-last:data-[slot=card]:corner-b-l *:not-last:data-[slot=card]:before:rounded-b-[calc(var(--radius-l)-1px)] *:not-first:data-[slot=card]:corner-t-l *:not-first:data-[slot=card]:before:rounded-t-[calc(var(--radius-l)-1px)] *:data-[slot=card]:[clip-path:inset(-1rem_1px)] *:data-[slot=card]:first:[clip-path:inset(1px_1px_-1rem_1px_round_calc(var(--radius-2xl)-1px))] *:data-[slot=card]:last:[clip-path:inset(-1rem_1px_1px_1px_round_calc(var(--radius-2xl)-1px))] *:data-[slot=card]:shadow-none *:data-[slot=card]:before:hidden *:data-[slot=card]:bg-clip-padding",
      // Back office: flat, no lift and no inner highlight.
      "in-[.theme-lagon]:shadow-none in-[.theme-lagon]:before:shadow-none dark:in-[.theme-lagon]:before:shadow-none",
      className,
    ),
    "data-slot": "card-frame",
  };

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

function CardFrameHeader({ className, render, ...props }: useRender.ComponentProps<"div">) {
  const defaultProps = {
    className: cn("relative flex flex-col px-xxl py-xl", className),
    "data-slot": "card-frame-header",
  };

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

function CardFrameTitle({ className, render, ...props }: useRender.ComponentProps<"div">) {
  const defaultProps = {
    className: cn("font-heavy text-body-m", className),
    "data-slot": "card-frame-title",
  };

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

function CardFrameDescription({ className, render, ...props }: useRender.ComponentProps<"div">) {
  const defaultProps = {
    className: cn("text-muted-foreground text-body-m", className),
    "data-slot": "card-frame-description",
  };

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

function CardFrameFooter({ className, render, ...props }: useRender.ComponentProps<"div">) {
  const defaultProps = {
    className: cn("px-xxl py-xl", className),
    "data-slot": "card-frame-footer",
  };

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

function CardHeader({ className, render, ...props }: useRender.ComponentProps<"div">) {
  const defaultProps = {
    className: cn(
      "grid auto-rows-min grid-rows-[auto_auto] items-start gap-s in-[[data-slot=card]:has(>[data-slot=card-panel])]:pb-xl has-data-[slot=card-action]:grid-cols-[1fr_auto]",
      CARD_PADDING,
      className,
    ),
    "data-slot": "card-header",
  };

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

function CardTitle({ className, render, ...props }: useRender.ComponentProps<"div">) {
  const defaultProps = {
    className: cn(
      "font-heavy text-body-l leading-none",
      "[&_svg]:hidden",
      "[&_svg]:text-primary [&_svg]:size-5 [&_svg]:stroke-2",
      className,
    ),
    "data-slot": "card-title",
  };

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

function CardDescription({ className, render, ...props }: useRender.ComponentProps<"div">) {
  const defaultProps = {
    className: cn("text-muted-foreground text-body-m", className),
    "data-slot": "card-description",
  };

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

function CardAction({ className, render, ...props }: useRender.ComponentProps<"div">) {
  const defaultProps = {
    className: cn(
      "col-start-2 row-span-2 row-start-1 self-start justify-self-end inline-flex",
      className,
    ),
    "data-slot": "card-action",
  };

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

function CardPanel({ className, render, ...props }: useRender.ComponentProps<"div">) {
  const defaultProps = {
    className: cn(
      "flex-1 in-[[data-slot=card]:has(>[data-slot=card-header]:not(.border-b))]:pt-zero in-[[data-slot=card]:has(>[data-slot=card-footer]:not(.border-t))]:pb-zero",
      CARD_PADDING,
      className,
    ),
    "data-slot": "card-panel",
  };

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

function CardFooter({ className, render, ...props }: useRender.ComponentProps<"div">) {
  const defaultProps = {
    className: cn(
      "flex items-center in-[[data-slot=card]:has(>[data-slot=card-panel])]:pt-xl",
      CARD_PADDING,
      className,
    ),
    "data-slot": "card-footer",
  };

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

export {
  Card,
  cardVariants,
  CardFrame,
  CardFrameHeader,
  CardFrameTitle,
  CardFrameDescription,
  CardFrameFooter,
  CardAction,
  CardDescription,
  CardFooter,
  CardHeader,
  CardPanel,
  CardPanel as CardContent,
  CardTitle,
};

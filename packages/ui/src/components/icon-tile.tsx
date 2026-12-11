"use client";

import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@louez/utils";

/**
 * An icon on a tile: the picture of a row, an empty state, a dialog. One
 * tile for the back office and the storefronts, flat (no dome, no gradient).
 *
 * - `soft`: the tone's wash, its ink (the default).
 * - `key`: a white key lifted by `shadow-key`, the tone colours the icon only.
 * - `solid`: the tone's full colour (neutral, primary and the alert tones;
 *   the status tones fall back to `soft`).
 *
 * Decorative by default (`aria-hidden`): the row or the heading beside it
 * says what it means. Pass `aria-hidden={false}` and a label when it stands
 * alone.
 */
const iconTileVariants = cva(
  "inline-flex shrink-0 items-center justify-center [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    defaultVariants: {
      shape: "square",
      size: "md",
      tone: "neutral",
      variant: "soft",
    },
    variants: {
      size: {
        xs: "size-6 [&_svg:not([class*='size-'])]:size-3.5",
        sm: "size-8 [&_svg:not([class*='size-'])]:size-4",
        md: "size-9 [&_svg:not([class*='size-'])]:size-4.5",
        lg: "size-10 [&_svg:not([class*='size-'])]:size-5",
        xl: "size-12 [&_svg:not([class*='size-'])]:size-5",
        "2xl": "size-16 [&_svg:not([class*='size-'])]:size-7 [&_svg]:stroke-[1.75]",
      },
      shape: {
        square: "",
        round: "corner-full",
      },
      tone: {
        neutral: "",
        muted: "",
        primary: "",
        info: "",
        success: "",
        warning: "",
        error: "",
        pending: "",
        progress: "",
        submitted: "",
        review: "",
      },
      variant: {
        soft: "",
        key: "bg-card shadow-key dark:bg-card",
        solid: "",
      },
    },
    compoundVariants: [
      // Square corners grow with the tile.
      { shape: "square", size: ["xs", "sm", "md"], className: "corner-m" },
      { shape: "square", size: "lg", className: "corner-l" },
      { shape: "square", size: ["xl", "2xl"], className: "corner-xl" },

      // Soft: the tone's wash and ink. `solid` falls back here for the
      // status tones, which have no full colour of their own.
      { variant: "soft", tone: "neutral", className: "bg-muted text-foreground" },
      { variant: "soft", tone: "primary", className: "bg-primary/10 text-primary-ink" },
      { variant: "soft", tone: "info", className: "bg-info/10 text-info" },
      {
        variant: ["soft", "solid"],
        tone: "muted",
        className: "bg-muted-foreground/9 text-muted-foreground",
      },
      {
        variant: ["soft", "solid"],
        tone: "pending",
        className: "bg-reservation-pending-soft text-reservation-pending-text",
      },
      {
        variant: ["soft", "solid"],
        tone: "progress",
        className: "bg-reservation-ongoing-soft text-reservation-ongoing-text",
      },
      {
        variant: ["soft", "solid"],
        tone: "submitted",
        className: "bg-reservation-quote-soft text-reservation-quote-text",
      },
      {
        variant: ["soft", "solid"],
        tone: "review",
        className: "bg-warning/10 text-warning-ink",
      },
      {
        variant: "soft",
        tone: "success",
        className: "bg-reservation-confirmed-soft text-reservation-confirmed-text",
      },
      {
        variant: "soft",
        tone: "warning",
        className: "bg-warning/10 text-warning-ink",
      },
      {
        variant: "soft",
        tone: "error",
        className: "bg-reservation-rejected-soft text-reservation-rejected-text",
      },

      // Key: the surface is the variant's, the tone colours the icon.
      { variant: "key", tone: "neutral", className: "text-foreground" },
      { variant: "key", tone: "muted", className: "text-muted-foreground" },
      { variant: "key", tone: "primary", className: "text-primary-ink" },
      { variant: "key", tone: "info", className: "text-info" },
      { variant: "key", tone: "success", className: "text-success" },
      { variant: "key", tone: "warning", className: "text-warning" },
      { variant: "key", tone: "error", className: "text-destructive" },
      { variant: "key", tone: "pending", className: "text-reservation-pending-text" },
      { variant: "key", tone: "progress", className: "text-reservation-ongoing-text" },
      { variant: "key", tone: "submitted", className: "text-reservation-quote-text" },
      { variant: "key", tone: "review", className: "text-warning-ink" },

      // Solid: the tone's full colour.
      { variant: "solid", tone: "neutral", className: "bg-foreground text-background" },
      { variant: "solid", tone: "primary", className: "bg-primary text-primary-foreground" },
      { variant: "solid", tone: "info", className: "bg-info text-info-foreground" },
      { variant: "solid", tone: "success", className: "bg-success text-success-foreground" },
      { variant: "solid", tone: "warning", className: "bg-warning text-warning-foreground" },
      {
        variant: "solid",
        tone: "error",
        className: "bg-destructive text-destructive-foreground",
      },
    ],
  },
);

type IconTileVariantProps = VariantProps<typeof iconTileVariants>;

interface IconTileProps extends useRender.ComponentProps<"span"> {
  size?: IconTileVariantProps["size"];
  tone?: IconTileVariantProps["tone"];
  shape?: IconTileVariantProps["shape"];
  variant?: IconTileVariantProps["variant"];
}

function IconTile({ className, size, tone, shape, variant, render, ...props }: IconTileProps) {
  const defaultProps = {
    "aria-hidden": true,
    className: cn(iconTileVariants({ className, shape, size, tone, variant })),
    "data-slot": "icon-tile",
    // `null` opts out of a variant (a caller sizing the tile itself).
    "data-size": size === null ? undefined : (size ?? "md"),
    "data-tone": tone === null ? undefined : (tone ?? "neutral"),
    "data-shape": shape === null ? undefined : (shape ?? "square"),
    "data-variant": variant === null ? undefined : (variant ?? "soft"),
  };

  return useRender({
    defaultTagName: "span",
    props: mergeProps<"span">(defaultProps, props),
    render,
  });
}

export { IconTile, iconTileVariants, type IconTileProps };

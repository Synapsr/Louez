"use client";

import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";
import { XIcon } from "lucide-react";

import { cn } from "@louez/utils";

import { useUiLabels } from "./ui-labels-provider";

/**
 * A choice in a row of choices (a filter, a category, an applied facet).
 * The consumer gives the element (`render={<button type="button" />}` or a
 * link) and its state for assistive tech (`aria-pressed`, `aria-current`);
 * `selected` only paints it.
 */
const chipVariants = cva(
  [
    "group/chip inline-flex items-center gap-s whitespace-nowrap corner-full edge-s border-input bg-background text-foreground outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background",
    // Clickable chips only (a button or a link), not a static span.
    "[:is(button,a)&]:cursor-pointer [:is(button,a)&]:not-data-removable:hover:bg-muted",
  ],
  {
    defaultVariants: {
      size: "default",
    },
    variants: {
      size: {
        default: "py-s ps-l pe-l text-body-m",
        sm: "py-xs px-m text-body-s",
      },
      selected: {
        true: "border-primary bg-primary text-primary-foreground [:is(button,a)&]:not-data-removable:hover:bg-primary/90",
      },
      removable: {
        true: "",
      },
    },
    compoundVariants: [
      // The ×'s round ground is as tall as the label line: the end inset
      // equals the vertical one, so the ground is concentric with the pill.
      { size: "default", removable: true, className: "pe-s" },
      { size: "sm", removable: true, className: "pe-xs" },
    ],
  },
);

interface ChipProps extends useRender.ComponentProps<"span"> {
  size?: VariantProps<typeof chipVariants>["size"];
  /** Paints the chip as chosen. Pair it with `aria-pressed` or `aria-current`. */
  selected?: boolean;
  /** Ends the chip with a ×: clicking the chip removes the choice. */
  removable?: boolean;
  /** What a screen reader hears for the ×; the app's « remove » by default. */
  removeLabel?: string;
}

function Chip({
  className,
  size,
  selected,
  removable,
  removeLabel,
  render,
  children,
  ...props
}: ChipProps) {
  const labels = useUiLabels();

  const defaultProps = {
    className: cn(chipVariants({ className, removable, selected, size })),
    children: removable ? (
      <>
        {children}
        {/* The whole chip removes the choice, so the ×'s ground answers the
            chip's hover and focus: a round veil on the × only. */}
        <span
          aria-hidden="true"
          className={cn(
            // As tall as the label line (the chip's content box).
            "inline-flex shrink-0 items-center justify-center corner-full transition-colors",
            size === "sm" ? "size-(--line-s)" : "size-(--line-m)",
            selected
              ? "text-current group-hover/chip:bg-primary-foreground/15 group-focus-visible/chip:bg-primary-foreground/15"
              : "text-muted-foreground group-hover/chip:bg-foreground/10 group-hover/chip:text-foreground group-focus-visible/chip:bg-foreground/10 group-focus-visible/chip:text-foreground",
          )}
          data-slot="chip-remove"
        >
          <XIcon className={size === "sm" ? "size-3" : "size-3.5"} data-slot="chip-remove-icon" />
        </span>
        <span className="sr-only">{removeLabel ?? labels.remove}</span>
      </>
    ) : (
      children
    ),
    "data-slot": "chip",
    "data-size": size ?? "default",
    "data-selected": selected ? "" : undefined,
    "data-removable": removable ? "" : undefined,
  };

  return useRender({
    defaultTagName: "span",
    props: mergeProps<"span">(defaultProps, props),
    render,
  });
}

export { Chip, chipVariants, type ChipProps };

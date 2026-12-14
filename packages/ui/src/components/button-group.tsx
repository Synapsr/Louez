"use client";

import type { ComponentProps } from "react";

import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";

import { Separator } from "@louez/ui/components/separator";
import { cn } from "@louez/utils";

type ButtonGroupOrientation = "horizontal" | "vertical";

type ButtonGroupProps = useRender.ComponentProps<"div"> & {
  orientation?: ButtonGroupOrientation;
};

/**
 * Buttons joined into one control: a split button (the action and a chevron
 * opening the related ones) or a pair of outline buttons. The group only
 * squares the inner corners and drops the doubled stroke; each `Button`
 * keeps its own variant, size and height, so give every half the same size.
 * Back office buttons are pills, hence the `.theme-lagon` twins.
 */
function ButtonGroup({
  className,
  orientation = "horizontal",
  render,
  ...props
}: ButtonGroupProps) {
  const defaultProps = {
    className: cn(
      "inline-flex items-stretch",
      orientation === "vertical" && "flex-col",
      // The fill runs under each button's transparent stroke, so two filled
      // halves meet without a gap.
      "*:data-[slot=button]:bg-clip-border",
      // A focused half lifts above its neighbours, ring included.
      "*:data-[slot=button]:focus-visible:z-10",
      // Focus: one ring around the whole control, on the group's corners (the
      // halves' outer ones), never a ring squared where two halves meet. The
      // group takes the buttons' default corners: a caller changing the
      // halves' corners gives the group the same class. The focused half
      // marks itself inside with a faint hairline, a second note under the
      // ring, so Tab still tells the action from its chevron.
      "corner-m in-[.theme-lagon]:corner-full transition-[box-shadow] duration-150 ease-lagon",
      "has-[>[data-slot=button]:focus-visible]:ring-1 has-[>[data-slot=button]:focus-visible]:ring-ring/50",
      "in-[.theme-lagon]:has-[>[data-slot=button]:focus-visible]:ring-2 in-[.theme-lagon]:has-[>[data-slot=button]:focus-visible]:ring-ring in-[.theme-lagon]:has-[>[data-slot=button]:focus-visible]:ring-offset-2 in-[.theme-lagon]:has-[>[data-slot=button]:focus-visible]:ring-offset-background",
      "*:data-[slot=button]:focus-visible:ring-1 *:data-[slot=button]:focus-visible:ring-inset *:data-[slot=button]:focus-visible:ring-offset-0 *:data-[slot=button]:focus-visible:ring-ring/40",
      // No press shrink: a half that scales pulls away from its neighbour
      // and the control reads as two. Outranks the button's own press.
      "*:data-[slot=button]:active:not-aria-[haspopup]:scale-100",
      // Corners squared by the halves' neighbours among the group's
      // buttons, not by `:first-child`/`:last-child`: an open menu inside the
      // group drops its focus guards and portal beside the chevron, which
      // stopped being the last child and lost its outer corners.
      orientation === "vertical"
        ? [
            "[&>[data-slot=button]~[data-slot=button]]:corner-t-zero [&>[data-slot=button]:has(~[data-slot=button])]:corner-b-zero [&>[data-slot=button]~[data-slot=button]]:edge-t-none",
            "in-[.theme-lagon]:[&>[data-slot=button]~[data-slot=button]]:corner-t-zero in-[.theme-lagon]:[&>[data-slot=button]:has(~[data-slot=button])]:corner-b-zero",
          ]
        : [
            "[&>[data-slot=button]~[data-slot=button]]:corner-s-zero [&>[data-slot=button]:has(~[data-slot=button])]:corner-e-zero [&>[data-slot=button]~[data-slot=button]]:edge-s-none",
            "in-[.theme-lagon]:[&>[data-slot=button]~[data-slot=button]]:corner-s-zero in-[.theme-lagon]:[&>[data-slot=button]:has(~[data-slot=button])]:corner-e-zero",
          ],
      className,
    ),
    role: "group",
    "data-slot": "button-group",
    "data-orientation": orientation,
  };

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

/**
 * The hairline between two halves of a `ButtonGroup`. Vertical by default,
 * for a horizontal group.
 */
function ButtonGroupSeparator({
  className,
  orientation = "vertical",
  ...props
}: ComponentProps<typeof Separator>) {
  return (
    <Separator
      className={cn("bg-border self-stretch", className)}
      orientation={orientation}
      {...props}
      data-slot="button-group-separator"
    />
  );
}

export { ButtonGroup, ButtonGroupSeparator, type ButtonGroupProps };

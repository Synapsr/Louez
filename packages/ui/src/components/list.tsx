"use client";

import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";
import { ChevronRightIcon } from "lucide-react";

import { cn } from "@louez/utils";

/**
 * The row lists of the back office (latest reservations, customers, a
 * product's units…): a leading tile, a title over a description, a trailing
 * value and, for a row that opens something, a chevron that nudges on hover.
 * Each row is a `ListItem`; render it as a link or a button with `render` and
 * mark it `interactive`. A `ul` may only hold `li`s: wrap such a row in its own
 * `<li>`, or render the `List` as a `div` (`render={<div />}`).
 */

const listVariants = cva("", {
  defaultVariants: {
    variant: "plain",
  },
  variants: {
    variant: {
      divided: "divide-y divide-border/70",
      plain: "flex flex-col",
      spaced: "flex flex-col gap-xxs",
    },
  },
});

type ListVariant = NonNullable<VariantProps<typeof listVariants>["variant"]>;

interface ListProps extends useRender.ComponentProps<"ul"> {
  /** `divided`: hairlines between rows; `spaced`: a small gap; `plain`: rows touch. */
  variant?: ListVariant;
}

function List({ className, variant = "plain", render, ...props }: ListProps) {
  const defaultProps = {
    className: cn(listVariants({ variant }), className),
    "data-slot": "list",
    "data-variant": variant,
  };

  return useRender({
    defaultTagName: "ul",
    props: mergeProps<"ul">(defaultProps, props),
    render,
  });
}

const listItemVariants = cva("group/list-item flex min-w-0 items-center gap-l", {
  defaultVariants: {
    density: "default",
    interactive: false,
  },
  variants: {
    density: {
      compact: "px-m py-m",
      default: "px-m py-l sm:px-l",
      none: "",
    },
    interactive: {
      false: "",
      true: "corner-l transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer",
    },
  },
});

type ListItemDensity = NonNullable<VariantProps<typeof listItemVariants>["density"]>;

interface ListItemProps extends useRender.ComponentProps<"li"> {
  /** A row that opens something (rendered as a link or a button): the hover wash and focus ring. */
  interactive?: boolean;
  density?: ListItemDensity;
}

function ListItem({
  className,
  interactive = false,
  density = "default",
  render,
  ...props
}: ListItemProps) {
  const defaultProps = {
    className: cn(listItemVariants({ density, interactive }), className),
    "data-slot": "list-item",
    "data-density": density,
    "data-interactive": interactive ? "" : undefined,
  };

  return useRender({
    defaultTagName: "li",
    props: mergeProps<"li">(defaultProps, props),
    render,
  });
}

/** An icon tile or an avatar. */
function ListItemLeading({ className, render, ...props }: useRender.ComponentProps<"div">) {
  const defaultProps = {
    className: cn("shrink-0", className),
    "data-slot": "list-item-leading",
  };

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

function ListItemContent({ className, render, ...props }: useRender.ComponentProps<"div">) {
  const defaultProps = {
    className: cn("min-w-0 flex-1 space-y-xxs", className),
    "data-slot": "list-item-content",
  };

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

function ListItemTitle({ className, render, ...props }: useRender.ComponentProps<"div">) {
  const defaultProps = {
    className: cn("flex min-w-0 items-center gap-m", className),
    "data-slot": "list-item-title",
  };

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

function ListItemDescription({ className, render, ...props }: useRender.ComponentProps<"div">) {
  const defaultProps = {
    className: cn("text-muted-foreground flex min-w-0 items-center gap-s text-body-m", className),
    "data-slot": "list-item-description",
  };

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

/** The value at the end of the row (an amount, a count…), before the chevron. */
function ListItemTrailing({ className, render, ...props }: useRender.ComponentProps<"div">) {
  const defaultProps = {
    className: cn("shrink-0 text-body-m font-medium tabular-nums", className),
    "data-slot": "list-item-trailing",
  };

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

/**
 * The row's affordance: always drawn (a reveal on `:hover` never fires on
 * touch), it nudges to the right when the row is hovered.
 */
function ListItemChevron({ className, render, ...props }: useRender.ComponentProps<"svg">) {
  const defaultProps = {
    "aria-hidden": true,
    className: cn(
      "text-muted-foreground/60 group-hover/list-item:text-muted-foreground size-4 shrink-0 transition-transform group-hover/list-item:translate-x-0.5",
      className,
    ),
    "data-slot": "list-item-chevron",
  };

  return useRender({
    defaultTagName: "svg",
    props: mergeProps<"svg">(defaultProps, props),
    render: render ?? <ChevronRightIcon />,
  });
}

export {
  List,
  ListItem,
  ListItemChevron,
  ListItemContent,
  ListItemDescription,
  ListItemLeading,
  ListItemTitle,
  ListItemTrailing,
  listItemVariants,
  listVariants,
};
export type { ListItemDensity, ListItemProps, ListProps, ListVariant };

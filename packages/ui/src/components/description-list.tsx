"use client";

import { createContext, useContext } from "react";

import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@louez/utils";

/**
 * Terms and their values: a price summary (`inline`, the value at the end of
 * the line, the total emphasised), a record's facts (`stacked`, the value
 * under its term) or a grid of facts (`grid`). The list's layout reaches its
 * items through context.
 */

const descriptionListVariants = cva("", {
  defaultVariants: {
    columns: 2,
    layout: "inline",
  },
  compoundVariants: [{ className: "lg:grid-cols-3", columns: 3, layout: "grid" }],
  variants: {
    columns: {
      2: "",
      3: "",
    },
    layout: {
      grid: "grid gap-x-xl gap-y-l sm:grid-cols-2",
      inline: "flex flex-col gap-m",
      stacked: "flex flex-col gap-l",
    },
  },
});

type DescriptionListLayout = NonNullable<VariantProps<typeof descriptionListVariants>["layout"]>;

const DescriptionListContext = createContext<DescriptionListLayout>("inline");

interface DescriptionListProps extends useRender.ComponentProps<"dl"> {
  layout?: DescriptionListLayout;
  /** Grid layout only: 3 columns from `lg`. */
  columns?: 2 | 3;
}

function DescriptionList({
  className,
  layout = "inline",
  columns = 2,
  render,
  ...props
}: DescriptionListProps) {
  const defaultProps = {
    className: cn(descriptionListVariants({ columns, layout }), className),
    "data-slot": "description-list",
    "data-layout": layout,
  };

  const element = useRender({
    defaultTagName: "dl",
    props: mergeProps<"dl">(defaultProps, props),
    render,
  });

  return (
    <DescriptionListContext.Provider value={layout}>{element}</DescriptionListContext.Provider>
  );
}

const descriptionItemVariants = cva("", {
  defaultVariants: {
    emphasis: null,
    layout: "inline",
  },
  variants: {
    emphasis: {
      total:
        "edge-t-s border-border pt-m [&_dt]:text-foreground [&_dt]:font-heavy [&_dd]:font-heavy",
    },
    layout: {
      grid: "flex flex-col gap-xxs",
      inline: "flex items-baseline justify-between gap-xl",
      stacked: "flex flex-col gap-xxs",
    },
  },
});

interface DescriptionItemProps extends useRender.ComponentProps<"div"> {
  /** `total`: the closing line of a summary, under a hairline, in heavy type. */
  emphasis?: "total";
}

/** One term and its value(s). */
function DescriptionItem({ className, emphasis, render, ...props }: DescriptionItemProps) {
  const layout = useContext(DescriptionListContext);
  const defaultProps = {
    className: cn(descriptionItemVariants({ emphasis, layout }), className),
    "data-slot": "description-item",
    "data-emphasis": emphasis,
  };

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

function DescriptionTerm({ className, render, ...props }: useRender.ComponentProps<"dt">) {
  const defaultProps = {
    className: cn("text-muted-foreground text-body-m", className),
    "data-slot": "description-term",
  };

  return useRender({
    defaultTagName: "dt",
    props: mergeProps<"dt">(defaultProps, props),
    render,
  });
}

function DescriptionDetails({ className, render, ...props }: useRender.ComponentProps<"dd">) {
  const layout = useContext(DescriptionListContext);
  const defaultProps = {
    className: cn(
      "text-body-m text-foreground",
      layout === "inline" && "text-end font-medium tabular-nums",
      className,
    ),
    "data-slot": "description-details",
  };

  return useRender({
    defaultTagName: "dd",
    props: mergeProps<"dd">(defaultProps, props),
    render,
  });
}

export {
  DescriptionDetails,
  DescriptionItem,
  DescriptionList,
  DescriptionTerm,
  descriptionItemVariants,
  descriptionListVariants,
};
export type { DescriptionItemProps, DescriptionListLayout, DescriptionListProps };

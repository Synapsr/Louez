"use client";

import { createContext, useContext } from "react";

import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@louez/utils";

/**
 * A figure with its label: the label and an optional icon on top, the value
 * (with its badges) below, a line of context under it. The surface around it
 * is the caller's (a `Card`, a cell).
 */
const statVariants = cva("flex min-w-0 flex-col", {
  defaultVariants: {
    density: "default",
  },
  variants: {
    density: {
      default: "gap-l",
      compact: "gap-m",
    },
  },
});

const statValueVariants = cva("font-heavy tabular-nums", {
  defaultVariants: {
    density: "default",
    tone: "default",
  },
  variants: {
    density: {
      default: "text-body-xl sm:text-body-xxl",
      compact: "text-body-l sm:text-body-xl",
    },
    // The value alone takes the colour; the label stays muted.
    tone: {
      default: "",
      success: "text-success",
      warning: "text-warning",
      error: "text-destructive",
      info: "text-info",
    },
  },
});

type StatDensity = NonNullable<VariantProps<typeof statValueVariants>["density"]>;
type StatTone = NonNullable<VariantProps<typeof statValueVariants>["tone"]>;

const StatContext = createContext<{ density: StatDensity; tone: StatTone }>({
  density: "default",
  tone: "default",
});

type StatProps = useRender.ComponentProps<"div"> & {
  density?: StatDensity;
  tone?: StatTone;
};

function Stat({ className, density = "default", render, tone = "default", ...props }: StatProps) {
  const defaultProps = {
    className: cn(statVariants({ density }), className),
    "data-density": density,
    "data-slot": "stat",
    "data-tone": tone,
  };

  const element = useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });

  return <StatContext.Provider value={{ density, tone }}>{element}</StatContext.Provider>;
}

/** The label, with the optional icon (`StatAside`) at its end. */
function StatHeader({ className, render, ...props }: useRender.ComponentProps<"div">) {
  const defaultProps = {
    className: cn("flex items-start justify-between gap-s sm:gap-m", className),
    "data-slot": "stat-header",
  };

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

function StatLabel({ className, render, ...props }: useRender.ComponentProps<"p">) {
  const defaultProps = {
    className: cn(
      "text-muted-foreground min-w-0 text-body-s font-medium sm:text-body-m",
      className,
    ),
    "data-slot": "stat-label",
  };

  return useRender({
    defaultTagName: "p",
    props: mergeProps<"p">(defaultProps, props),
    render,
  });
}

/** The optional icon slot beside the label. */
function StatAside({ className, render, ...props }: useRender.ComponentProps<"div">) {
  const defaultProps = {
    className: cn("shrink-0", className),
    "data-slot": "stat-aside",
  };

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

/** The value and the badges that qualify it, on one wrapping line. */
function StatMeta({ className, render, ...props }: useRender.ComponentProps<"div">) {
  const defaultProps = {
    className: cn("flex flex-wrap items-center gap-x-m gap-y-xs", className),
    "data-slot": "stat-meta",
  };

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

function StatValue({ className, render, ...props }: useRender.ComponentProps<"span">) {
  const { density, tone } = useContext(StatContext);
  const defaultProps = {
    className: cn(statValueVariants({ density, tone }), className),
    "data-slot": "stat-value",
  };

  return useRender({
    defaultTagName: "span",
    props: mergeProps<"span">(defaultProps, props),
    render,
  });
}

function StatDescription({ className, render, ...props }: useRender.ComponentProps<"p">) {
  const defaultProps = {
    className: cn("text-muted-foreground truncate text-body-s", className),
    "data-slot": "stat-description",
  };

  return useRender({
    defaultTagName: "p",
    props: mergeProps<"p">(defaultProps, props),
    render,
  });
}

export {
  Stat,
  StatAside,
  StatDescription,
  StatHeader,
  StatLabel,
  StatMeta,
  StatValue,
  statValueVariants,
  statVariants,
};

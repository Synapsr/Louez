"use client";

import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@louez/utils";

/**
 * The empty state of a section or a page: a drawing, a title and a line, then
 * at most one quiet action, centred. The drawing is an `EmptyIllustration`
 * (no tile, shadow or border around it); the callers bring the words. The
 * standard is « États vides » in `docs/design/DA.md`.
 */
const emptyStateVariants = cva(
  "flex flex-col items-center justify-center gap-l px-xl text-center",
  {
    defaultVariants: {
      size: "section",
    },
    variants: {
      size: {
        // Inside a card or a panel.
        section: "py-[calc(var(--space-xxl)*4/3)]",
        // A whole page with nothing in it yet.
        page: "py-[calc(var(--space-xxl)*2)]",
      },
    },
  },
);

type EmptyStateProps = useRender.ComponentProps<"div"> & VariantProps<typeof emptyStateVariants>;

function EmptyState({ className, render, size, ...props }: EmptyStateProps) {
  const defaultProps = {
    className: cn(emptyStateVariants({ size }), className),
    "data-size": size ?? "section",
    "data-slot": "empty-state",
  };

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

/** Holds the state's drawing (an `EmptyIllustration`). */
function EmptyStateMedia({ className, render, ...props }: useRender.ComponentProps<"div">) {
  const defaultProps = {
    className: cn("flex shrink-0 items-center justify-center", className),
    "data-slot": "empty-state-media",
  };

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

/** Wraps the title and the description. */
function EmptyStateContent({ className, render, ...props }: useRender.ComponentProps<"div">) {
  const defaultProps = {
    className: cn("space-y-xs", className),
    "data-slot": "empty-state-content",
  };

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

/** A paragraph by default; `render={<h2 />}` when it heads the page. */
function EmptyStateTitle({ className, render, ...props }: useRender.ComponentProps<"p">) {
  const defaultProps = {
    className: cn("font-medium", className),
    "data-slot": "empty-state-title",
  };

  return useRender({
    defaultTagName: "p",
    props: mergeProps<"p">(defaultProps, props),
    render,
  });
}

function EmptyStateDescription({ className, render, ...props }: useRender.ComponentProps<"p">) {
  const defaultProps = {
    className: cn("text-muted-foreground text-body-m text-balance", className),
    "data-slot": "empty-state-description",
  };

  return useRender({
    defaultTagName: "p",
    props: mergeProps<"p">(defaultProps, props),
    render,
  });
}

function EmptyStateActions({ className, render, ...props }: useRender.ComponentProps<"div">) {
  const defaultProps = {
    className: cn("flex flex-wrap items-center justify-center gap-m", className),
    "data-slot": "empty-state-actions",
  };

  return useRender({
    defaultTagName: "div",
    props: mergeProps<"div">(defaultProps, props),
    render,
  });
}

export {
  EmptyState,
  EmptyStateActions,
  EmptyStateContent,
  EmptyStateDescription,
  EmptyStateMedia,
  EmptyStateTitle,
  emptyStateVariants,
};

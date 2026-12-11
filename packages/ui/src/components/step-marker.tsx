"use client";

import type { ComponentProps, ReactNode } from "react";

import { cva } from "class-variance-authority";
import { Check } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";

import { cn } from "@louez/utils";

type StepState = "upcoming" | "current" | "done";
type StepMarkerSize = "default" | "sm";

const stepMarkerVariants = cva(
  [
    "relative inline-flex shrink-0 items-center justify-center corner-full",
    "text-body-s font-medium tabular-nums leading-none",
    "transition-[background-color,color,box-shadow,border-color] duration-300 ease-lagon",
  ],
  {
    defaultVariants: { size: "default", state: "upcoming" },
    variants: {
      size: {
        default: "size-6",
        sm: "size-5 text-body-xs",
      },
      state: {
        upcoming: "bg-background text-muted-foreground edge-s border-border",
        // The storefront keeps its soft halo around the current step; the back
        // office reads it Outremer (chosen), flat.
        current: [
          "bg-primary text-primary-foreground ring-[1.5px] ring-primary/15",
          "in-[.theme-lagon]:bg-info in-[.theme-lagon]:text-info-foreground in-[.theme-lagon]:ring-0",
        ],
        // Done: the store's colour, ink in the back office.
        done: "bg-primary text-primary-foreground",
      },
    },
  },
);

const ICON_SPRING = { type: "spring", duration: 0.3, bounce: 0 } as const;
const HIDDEN = { scale: 0.25, opacity: 0, filter: "blur(4px)" };
const SHOWN = { scale: 1, opacity: 1, filter: "blur(0px)" };

interface StepMarkerProps extends Omit<ComponentProps<"span">, "children"> {
  state: StepState;
  size?: StepMarkerSize;
  /** The step's number (or a short mark). Kept for screen readers once done. */
  children?: ReactNode;
}

/**
 * A numbered step chip. Done, it shows a check and keeps its number for
 * screen readers; the number and the check swap with a blur and a scale
 * (the motion Stepper's chips always had).
 */
function StepMarker({ state, size = "default", className, children, ...props }: StepMarkerProps) {
  const isDone = state === "done";

  return (
    <span
      className={cn(stepMarkerVariants({ size, state }), className)}
      data-slot="step-marker"
      data-state={state}
      data-size={size}
      {...props}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={isDone ? "check" : "content"}
          aria-hidden={isDone || undefined}
          initial={HIDDEN}
          animate={SHOWN}
          exit={HIDDEN}
          transition={ICON_SPRING}
          className="absolute inset-0 flex items-center justify-center leading-none"
          data-slot="step-marker-content"
        >
          {isDone ? <Check className="size-3" strokeWidth={3} /> : children}
        </motion.span>
      </AnimatePresence>
      {isDone && children != null ? <span className="sr-only">{children}</span> : null}
    </span>
  );
}

function StepList({ className, ...props }: ComponentProps<"ol">) {
  return <ol className={cn("flex flex-col gap-l", className)} data-slot="step-list" {...props} />;
}

interface StepListItemProps extends ComponentProps<"li"> {
  state: StepState;
  /** What the marker shows: the step's number, usually. */
  step: ReactNode;
  /** Draws a line from this item's marker down to the next item. */
  connector?: boolean;
  size?: StepMarkerSize;
}

function StepListItem({
  state,
  step,
  connector = false,
  size = "default",
  className,
  children,
  ...props
}: StepListItemProps) {
  return (
    <li
      aria-current={state === "current" ? "step" : undefined}
      className={cn("relative flex items-start gap-l", className)}
      data-slot="step-list-item"
      data-state={state}
      {...props}
    >
      {connector ? (
        <span
          aria-hidden
          className={cn(
            "absolute bottom-[calc(var(--space-l)*-1)] w-px -translate-x-1/2 bg-border",
            size === "sm" ? "top-5 left-2.5" : "top-6 left-3",
          )}
          data-slot="step-list-item-connector"
        />
      ) : null}
      <StepMarker state={state} size={size}>
        {step}
      </StepMarker>
      {children}
    </li>
  );
}

function StepListItemContent({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn("min-w-0 flex-1 space-y-xxs pt-xxs", className)}
      data-slot="step-list-item-content"
      {...props}
    />
  );
}

function StepListItemTitle({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn("text-body-m font-medium", className)}
      data-slot="step-list-item-title"
      {...props}
    />
  );
}

function StepListItemDescription({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn("text-muted-foreground text-body-m", className)}
      data-slot="step-list-item-description"
      {...props}
    />
  );
}

export {
  StepMarker,
  StepList,
  StepListItem,
  StepListItemContent,
  StepListItemTitle,
  StepListItemDescription,
  stepMarkerVariants,
  type StepMarkerProps,
  type StepListItemProps,
  type StepState,
};

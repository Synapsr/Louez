"use client";

import { Children, type ComponentProps, type ReactNode, createContext, useContext } from "react";

import type { RadioGroup as RadioGroupPrimitive } from "@base-ui/react/radio-group";
import { cva } from "class-variance-authority";

import { cn } from "@louez/utils";

import { Radio, RadioGroup } from "./radio-group";

type SegmentedControlSize = "sm" | "default";

/**
 * A short single choice as one strip of segments: a well, the chosen
 * segment a card on its hairline. Still a radio group underneath, so arrow
 * keys move the choice and a screen reader announces each segment as a
 * radio. Lagon rounds the well and its segments to pills (globals.css,
 * « Formes »).
 */
const segmentedControlVariants = cva("grid-flow-col auto-cols-fr gap-xxs corner-m bg-muted p-xxs", {
  defaultVariants: {
    fullWidth: false,
  },
  variants: {
    fullWidth: {
      true: "grid w-full",
      false: "inline-grid",
    },
  },
});

const segmentedControlItemVariants = cva(
  [
    // `relative` keeps the visually hidden radio inside its segment.
    "relative flex min-w-0 cursor-pointer items-center justify-center gap-s corner-s px-l",
    "font-medium text-muted-foreground transition-colors hover:text-foreground",
    "has-focus-visible:ring-2 has-focus-visible:ring-ring",
    "has-data-checked:bg-card has-data-checked:text-foreground has-data-checked:shadow-hairline",
    "has-data-disabled:cursor-not-allowed has-data-disabled:opacity-50 has-data-disabled:hover:text-muted-foreground",
    "[&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  ],
  {
    defaultVariants: {
      size: "default",
    },
    variants: {
      size: {
        default: "h-8 text-body-s",
        sm: "h-7 text-body-xs",
      },
    },
  },
);

const SegmentedControlContext = createContext<{ size: SegmentedControlSize }>({
  size: "default",
});

type SegmentedControlProps<Value> = Omit<RadioGroupPrimitive.Props<Value>, "className"> & {
  className?: string;
  size?: SegmentedControlSize;
  /** Stretches the strip to its container, segments sharing it equally. */
  fullWidth?: boolean;
};

function SegmentedControl<Value>({
  className,
  size = "default",
  fullWidth = false,
  ...props
}: SegmentedControlProps<Value>) {
  return (
    <SegmentedControlContext.Provider value={{ size }}>
      {/* RadioGroup applies the read-only section's `useControlsDisabled`. */}
      <RadioGroup
        {...props}
        className={cn(segmentedControlVariants({ fullWidth }), className)}
        data-size={size}
        data-slot="segmented-control"
      />
    </SegmentedControlContext.Provider>
  );
}

/** Extra label props pass through (a TooltipTrigger can render the segment). */
type SegmentedControlItemProps = Omit<ComponentProps<"label">, "children" | "className"> & {
  value: unknown;
  disabled?: boolean;
  /** A count beside the label (e.g. how many units). */
  count?: number;
  className?: string;
  children?: ReactNode;
};

/**
 * One segment. Leading icons sit beside the label; the label itself
 * truncates when the strip runs out of room.
 */
function SegmentedControlItem({
  value,
  disabled,
  count,
  className,
  children,
  ...props
}: SegmentedControlItemProps) {
  const { size } = useContext(SegmentedControlContext);

  return (
    <label
      {...props}
      className={cn(segmentedControlItemVariants({ size }), className)}
      data-size={size}
      data-slot="segmented-control-item"
    >
      <span className="sr-only">
        <Radio value={value} disabled={disabled} />
      </span>
      <SegmentLabel>{children}</SegmentLabel>
      {count !== undefined ? (
        <span className="text-muted-foreground tabular-nums" data-slot="segmented-control-count">
          {count}
        </span>
      ) : null}
    </label>
  );
}

/**
 * Splits a segment's children: the elements before any text (icons) render
 * as they are, the label from its first text on goes in one `truncate` span.
 */
function SegmentLabel({ children }: { children: ReactNode }) {
  const items = Children.toArray(children);
  const firstText = items.findIndex((item) => typeof item === "string" || typeof item === "number");
  const icons = firstText === -1 ? items : items.slice(0, firstText);
  const text = firstText === -1 ? [] : items.slice(firstText);

  return (
    <>
      {icons}
      {text.length > 0 ? <span className="truncate">{text}</span> : null}
    </>
  );
}

export {
  SegmentedControl,
  SegmentedControlItem,
  segmentedControlVariants,
  segmentedControlItemVariants,
  type SegmentedControlProps,
  type SegmentedControlItemProps,
};

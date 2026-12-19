"use client";

import { createContext, useContext } from "react";

import { Progress as ProgressPrimitive } from "@base-ui/react/progress";
import { cva } from "class-variance-authority";

import { cn } from "@louez/utils";

type ProgressTone = "default" | "success" | "warning" | "error" | "info";
type ProgressSize = "xs" | "sm" | "md";

/** The track: a full-width pill. `sm` is the bar every caller had before sizes. */
const progressTrackVariants = cva("block w-full overflow-hidden corner-full bg-input", {
  defaultVariants: { size: "sm" },
  variants: {
    size: {
      xs: "h-1",
      sm: "h-1.5",
      md: "h-2",
    },
  },
});

/** The tone's fill, shared by the indicator and a filled segment. */
const PROGRESS_TONES = {
  default: "bg-primary",
  success: "bg-success",
  warning: "bg-warning",
  error: "bg-destructive",
  info: "bg-info",
} satisfies Record<ProgressTone, string>;

const progressFillVariants = cva("", {
  defaultVariants: { tone: "default" },
  variants: { tone: PROGRESS_TONES },
});

/**
 * The indicator. Indeterminate (`value={null}`), Base UI gives it no width:
 * it fills the track and breathes instead (`animate-pulse`, still when the
 * viewer asks for reduced motion).
 */
const progressIndicatorVariants = cva(
  [
    "transition-all duration-500",
    "data-indeterminate:h-full data-indeterminate:w-full data-indeterminate:opacity-60 motion-safe:data-indeterminate:animate-pulse",
  ],
  {
    defaultVariants: { tone: "default" },
    variants: { tone: PROGRESS_TONES },
  },
);

interface ProgressContextValue {
  tone: ProgressTone;
  size: ProgressSize;
}

/**
 * Tone and size travel to the track and the indicator through context, so a
 * caller composing its own children (label, value, track) keeps them.
 */
const ProgressContext = createContext<ProgressContextValue>({ tone: "default", size: "sm" });

type ProgressProps = ProgressPrimitive.Root.Props & {
  tone?: ProgressTone;
  size?: ProgressSize;
  /**
   * Splits the bar into this many equal tracks, the first `value` of them
   * filled. `max` defaults to `segments`, so `value` counts segments.
   */
  segments?: number;
};

function Progress({
  className,
  children,
  tone = "default",
  size = "sm",
  segments,
  max,
  min = 0,
  value,
  ...props
}: ProgressProps) {
  const segmentCount = segments && segments > 0 ? Math.floor(segments) : undefined;
  const resolvedMax = max ?? segmentCount ?? 100;

  return (
    <ProgressContext.Provider value={{ tone, size }}>
      <ProgressPrimitive.Root
        className={cn("flex w-full flex-col gap-m", className)}
        data-slot="progress"
        data-tone={tone}
        data-size={size}
        max={resolvedMax}
        min={min}
        value={value}
        {...props}
      >
        {children ? (
          children
        ) : segmentCount ? (
          <ProgressSegments
            count={segmentCount}
            filled={filledSegments(value, min, resolvedMax, segmentCount)}
            indeterminate={value === null}
            size={size}
            tone={tone}
          />
        ) : (
          <ProgressTrack>
            <ProgressIndicator />
          </ProgressTrack>
        )}
      </ProgressPrimitive.Root>
    </ProgressContext.Provider>
  );
}

function filledSegments(value: number | null, min: number, max: number, count: number): number {
  if (value === null || !Number.isFinite(value) || max <= min) return 0;
  const ratio = (value - min) / (max - min);
  // The epsilon keeps 3 of 3 from landing on 2.9999… and dropping a segment.
  return Math.max(0, Math.min(count, Math.floor(ratio * count + 1e-9)));
}

function ProgressSegments({
  count,
  filled,
  indeterminate,
  size,
  tone,
}: {
  count: number;
  filled: number;
  indeterminate: boolean;
  size: ProgressSize;
  tone: ProgressTone;
}) {
  return (
    <div className="flex w-full items-center gap-xs" data-slot="progress-segments">
      {Array.from({ length: count }, (_, index) => {
        const isFilled = indeterminate || index < filled;
        return (
          <span
            key={index}
            className={cn(
              progressTrackVariants({ size }),
              "flex-1 transition-colors duration-500",
              isFilled && progressFillVariants({ tone }),
              indeterminate && "opacity-60 motion-safe:animate-pulse",
            )}
            data-slot="progress-segment"
            data-filled={isFilled ? "" : undefined}
          />
        );
      })}
    </div>
  );
}

function ProgressLabel({ className, ...props }: ProgressPrimitive.Label.Props) {
  return (
    <ProgressPrimitive.Label
      className={cn("font-medium text-body-m", className)}
      data-slot="progress-label"
      {...props}
    />
  );
}

function ProgressTrack({ className, ...props }: ProgressPrimitive.Track.Props) {
  const { size } = useContext(ProgressContext);
  return (
    <ProgressPrimitive.Track
      className={cn(progressTrackVariants({ size }), className)}
      data-slot="progress-track"
      {...props}
    />
  );
}

function ProgressIndicator({ className, ...props }: ProgressPrimitive.Indicator.Props) {
  const { tone } = useContext(ProgressContext);
  return (
    <ProgressPrimitive.Indicator
      className={cn(progressIndicatorVariants({ tone }), className)}
      data-slot="progress-indicator"
      {...props}
    />
  );
}

function ProgressValue({ className, ...props }: ProgressPrimitive.Value.Props) {
  return (
    <ProgressPrimitive.Value
      className={cn("text-body-m tabular-nums", className)}
      data-slot="progress-value"
      {...props}
    />
  );
}

export {
  Progress,
  ProgressLabel,
  ProgressTrack,
  ProgressIndicator,
  ProgressValue,
  progressTrackVariants,
  progressFillVariants,
  progressIndicatorVariants,
  type ProgressProps,
  type ProgressTone,
  type ProgressSize,
};

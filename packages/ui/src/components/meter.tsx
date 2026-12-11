"use client";

import { createContext, useContext } from "react";

import { Meter as MeterPrimitive } from "@base-ui/react/meter";

import {
  type ProgressSize,
  type ProgressTone,
  progressIndicatorVariants,
  progressTrackVariants,
} from "@louez/ui/components/progress";
import { cn } from "@louez/utils";

/**
 * A gauge for a known quantity (a quota used, a stock level), not a task
 * under way: the Progress recipes on Base UI's meter, so screen readers hear
 * a meter rather than a progress bar.
 */

interface MeterContextValue {
  tone: ProgressTone;
  size: ProgressSize;
}

const MeterContext = createContext<MeterContextValue>({ tone: "default", size: "sm" });

type MeterProps = MeterPrimitive.Root.Props & {
  tone?: ProgressTone;
  size?: ProgressSize;
};

function Meter({ className, children, tone = "default", size = "sm", ...props }: MeterProps) {
  return (
    <MeterContext.Provider value={{ tone, size }}>
      <MeterPrimitive.Root
        className={cn("flex w-full flex-col gap-m", className)}
        data-slot="meter"
        data-tone={tone}
        data-size={size}
        {...props}
      >
        {children ? (
          children
        ) : (
          <MeterTrack>
            <MeterIndicator />
          </MeterTrack>
        )}
      </MeterPrimitive.Root>
    </MeterContext.Provider>
  );
}

function MeterTrack({ className, ...props }: MeterPrimitive.Track.Props) {
  const { size } = useContext(MeterContext);
  return (
    <MeterPrimitive.Track
      className={cn(progressTrackVariants({ size }), className)}
      data-slot="meter-track"
      {...props}
    />
  );
}

function MeterIndicator({ className, ...props }: MeterPrimitive.Indicator.Props) {
  const { tone } = useContext(MeterContext);
  return (
    <MeterPrimitive.Indicator
      className={cn(progressIndicatorVariants({ tone }), className)}
      data-slot="meter-indicator"
      {...props}
    />
  );
}

function MeterLabel({ className, ...props }: MeterPrimitive.Label.Props) {
  return (
    <MeterPrimitive.Label
      className={cn("font-medium text-body-m", className)}
      data-slot="meter-label"
      {...props}
    />
  );
}

function MeterValue({ className, ...props }: MeterPrimitive.Value.Props) {
  return (
    <MeterPrimitive.Value
      className={cn("text-body-m tabular-nums", className)}
      data-slot="meter-value"
      {...props}
    />
  );
}

export { Meter, MeterTrack, MeterIndicator, MeterLabel, MeterValue, type MeterProps };

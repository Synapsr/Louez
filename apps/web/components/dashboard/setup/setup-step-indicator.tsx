"use client";

import { StepMarker } from "@louez/ui/components/step-marker";
import { cn } from "@louez/utils";

interface SetupStepIndicatorProps {
  completed: boolean;
  isCurrent: boolean;
}

/**
 * The dot in front of a setup step, ticked once the step is done. The text
 * beside it names the step, so the marker carries no number and stays hidden
 * from screen readers; the dashed ring of a step still to do is kept.
 */
export const SetupStepIndicator = ({ completed, isCurrent }: SetupStepIndicatorProps) => (
  <StepMarker
    aria-hidden
    size="sm"
    state={completed ? "done" : isCurrent ? "current" : "upcoming"}
    className={cn(!completed && !isCurrent && "border-dashed")}
  />
);

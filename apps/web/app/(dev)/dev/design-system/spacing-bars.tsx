import { cn } from "@louez/utils";

import type { MeasuredStep } from "./design-system.constants";
import { LiveValue } from "./live-value";

/** Spacing steps as bars of their width, each measured live. */
export const SpacingBars = ({ steps }: { steps: readonly MeasuredStep[] }) => (
  <div className="bg-card shadow-card grid gap-l corner-l p-xl sm:grid-cols-2">
    {steps.map((step) => (
      <LiveValue
        key={step.label}
        measure="width"
        className={cn("bg-color-1 h-4 corner-xs", step.className)}
        label={step.label}
        note={step.note}
      />
    ))}
  </div>
);

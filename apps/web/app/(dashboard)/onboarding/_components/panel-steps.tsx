import { Check } from "lucide-react";

import { IconTile } from "@louez/ui/components/icon-tile";
import { cn } from "@louez/utils";

interface PanelStepsProps {
  steps: ReadonlyArray<{ key: string; title: string; detail?: string }>;
  /**
   * The last step a demo beside it has played, 0-based: steps up to it are
   * ticked, the one it is on is in ink, the rest wait in grey. Without it,
   * every step reads the same.
   */
  doneThrough?: number;
}

/**
 * Numbered steps joined by a thin line, for a side panel that explains a
 * sequence (handling a booking request).
 */
export const PanelSteps = ({ steps, doneThrough }: PanelStepsProps) => (
  <ol className="space-y-zero">
    {steps.map((step, index) => {
      const done = doneThrough !== undefined && index <= doneThrough;
      const waiting = doneThrough !== undefined && index > doneThrough;
      return (
        <li key={step.key} className="relative flex gap-l pb-xl last:pb-zero">
          {index < steps.length - 1 && (
            <span
              aria-hidden
              className="bg-border absolute start-3.75 top-8.5 bottom-0.5 w-0.5 corner-full"
            />
          )}
          {/* The tile holds the step's number, read as before (a list styled
              without markers does not announce its numbers); a step played
              shows its tick over it. */}
          <IconTile
            aria-hidden={false}
            size="sm"
            shape="round"
            tone="primary"
            className={cn(
              "relative text-body-s font-heavy tabular-nums transition-colors duration-300",
              done && "bg-success text-success-foreground",
            )}
          >
            <span className={cn(done && "sr-only")}>{index + 1}</span>
            {done && (
              <Check
                key={`done-${doneThrough}-${index}`}
                aria-hidden
                strokeWidth={3}
                className="animate-in zoom-in-50 fade-in size-3.5 duration-300"
              />
            )}
          </IconTile>
          <div
            className={cn(
              "flex min-w-0 flex-col pt-xs text-body-m transition-opacity duration-300",
              waiting && "opacity-50",
            )}
          >
            <span className="font-medium">{step.title}</span>
            {step.detail && (
              <span className="text-muted-foreground text-body-s">{step.detail}</span>
            )}
          </div>
        </li>
      );
    })}
  </ol>
);

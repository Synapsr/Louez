import type { ReactNode } from "react";

import { Check } from "lucide-react";

import { Card, CardPanel } from "@louez/ui";
import { cn } from "@louez/utils";

/** `current`: the step to do now; `done`: folded to one line; `upcoming`: not reachable yet. */
export type VoiceSetupStepState = "current" | "done" | "upcoming";

interface VoiceSetupStepProps {
  id: string;
  index: number;
  title: ReactNode;
  state: VoiceSetupStepState;
  /** A compact action beside the title ("Modifier"). */
  action?: ReactNode;
  children: ReactNode;
}

const NUMBER_CLASSES: Record<VoiceSetupStepState, string> = {
  current: "bg-primary text-primary-foreground",
  done: "bg-success text-white",
  upcoming: "bg-muted text-muted-foreground",
};

/**
 * One step of the voice agent's setup, under the presentation: numbered like
 * the presentation's steps, framed while it is the one to do, dimmed while it
 * waits for the previous one. The title takes focus when the presentation's
 * action leads here.
 */
export const VoiceSetupStep = ({
  id,
  index,
  title,
  state,
  action,
  children,
}: VoiceSetupStepProps) => (
  <Card
    id={id}
    render={<section aria-labelledby={`${id}-title`} />}
    aria-current={state === "current" ? "step" : undefined}
    className={cn(
      "min-w-0 scroll-mt-6",
      state === "current" && "ring-primary/45 ring-2",
      state === "upcoming" && "bg-card/60",
    )}
  >
    <CardPanel className="space-y-4">
      <div className="flex min-h-8 items-center gap-3">
        <span
          aria-hidden="true"
          className={cn(
            "grid size-7 shrink-0 place-items-center rounded-full text-xs font-extrabold tabular-nums",
            NUMBER_CLASSES[state],
          )}
        >
          {state === "done" ? <Check className="size-3.5" strokeWidth={3.5} /> : index}
        </span>
        <h3
          id={`${id}-title`}
          tabIndex={-1}
          className={cn(
            "min-w-0 flex-1 text-base leading-snug font-semibold outline-none",
            state === "upcoming" && "text-muted-foreground",
          )}
        >
          {title}
        </h3>
        {action}
      </div>
      {children}
    </CardPanel>
  </Card>
);

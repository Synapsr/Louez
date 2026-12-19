import type { ReactNode } from "react";

import { ArrowLeft } from "lucide-react";

import { Button, Tooltip, TooltipContent, TooltipTrigger } from "@louez/ui";

interface VoiceSetupStepProps {
  id: string;
  title: ReactNode;
  /** Back to the presentation: the arrow leads the title, as on every page. */
  onBack: () => void;
  backLabel: string;
  children: ReactNode;
}

/**
 * The voice agent's setup, once the presentation's action asked for it: a
 * flat section on the page, the way back before its title, the title taking
 * focus as it opens.
 */
export const VoiceSetupStep = ({ id, title, onBack, backLabel, children }: VoiceSetupStepProps) => (
  <section id={id} aria-labelledby={`${id}-title`} className="min-w-0 scroll-mt-6 space-y-xl">
    <div className="flex min-h-8 items-center gap-l">
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              type="button"
              variant="outline"
              size="icon"
              touch
              aria-label={backLabel}
              className="shrink-0"
              onClick={onBack}
            />
          }
        >
          <ArrowLeft aria-hidden className="size-4" />
        </TooltipTrigger>
        <TooltipContent>{backLabel}</TooltipContent>
      </Tooltip>
      <h2 id={`${id}-title`} tabIndex={-1} className="min-w-0 text-body-l font-medium outline-none">
        {title}
      </h2>
    </div>
    {children}
  </section>
);

import { StepListItem } from "@louez/ui/components/step-marker";
import { cn } from "@louez/utils";

interface FlowStepProps {
  number: number;
  icon: React.ComponentType<{ className?: string }>;
  text: string;
  isActive?: boolean;
}

/**
 * One step of the booking walkthrough: a numbered line, not a box of its own,
 * so the steps read as one list inside the card (a `StepList`). The step being
 * told lights up in turn, as the current step. It is an illustration, not the
 * reader's progress, so no step is announced as the current one.
 */
export const FlowStep = ({ number, icon: Icon, text, isActive }: FlowStepProps) => {
  return (
    <StepListItem
      state={isActive ? "current" : "upcoming"}
      step={number}
      aria-current={undefined}
      className="items-center py-s"
    >
      <Icon
        className={cn(
          "size-4 shrink-0 transition-colors duration-300",
          isActive ? "text-primary-ink" : "text-muted-foreground",
        )}
      />
      <span
        className={cn(
          "min-w-0 text-body-m transition-colors duration-300",
          isActive ? "text-foreground font-medium" : "text-muted-foreground",
        )}
      >
        {text}
      </span>
    </StepListItem>
  );
};

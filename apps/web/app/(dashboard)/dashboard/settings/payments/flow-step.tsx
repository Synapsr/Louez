import { cn } from "@louez/utils";

interface FlowStepProps {
  number: number;
  icon: React.ComponentType<{ className?: string }>;
  text: string;
  isActive?: boolean;
}

/**
 * One step of the booking walkthrough: a numbered line, not a box of its own,
 * so the steps read as one list inside the card. The step being told lights
 * up in turn.
 */
export const FlowStep = ({ number, icon: Icon, text, isActive }: FlowStepProps) => {
  return (
    <li className="flex items-center gap-3 py-1.5">
      <span
        className={cn(
          "flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-medium transition-colors duration-300",
          isActive ? "bg-primary text-primary-foreground" : "bg-well text-muted-foreground",
        )}
      >
        {number}
      </span>
      <Icon
        className={cn(
          "size-4 shrink-0 transition-colors duration-300",
          isActive ? "text-primary-ink" : "text-muted-foreground",
        )}
      />
      <span
        className={cn(
          "min-w-0 text-sm transition-colors duration-300",
          isActive ? "text-foreground font-medium" : "text-muted-foreground",
        )}
      >
        {text}
      </span>
    </li>
  );
};

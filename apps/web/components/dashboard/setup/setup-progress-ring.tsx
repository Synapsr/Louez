import { cn } from "@louez/utils";

/**
 * Progress as a small ring. Green, the colour of progress, for the setup
 * list, in its ink shade (4.6:1 on the stone pill, the plain green is 2.9:1)
 * over a visible track; warning (its ink, which holds 3:1 as a mark) for one thing started
 * and not finished yet (online payment waiting on the owner or on Stripe),
 * open on what is left.
 */
export const SetupProgressRing = ({
  progress,
  tone = "success",
  className,
}: {
  progress: number;
  tone?: "success" | "unfinished";
  className?: string;
}) => {
  const radius = 10;
  const circumference = radius * 2 * Math.PI;

  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className={cn("size-5 shrink-0 -rotate-90", className)}
    >
      <circle
        cx="12"
        cy="12"
        r={radius}
        fill="none"
        stroke="currentColor"
        strokeWidth="3.5"
        className={
          tone === "success" ? "text-foreground/15" : "text-warning-ink/24"
        }
      />
      <circle
        cx="12"
        cy="12"
        r={radius}
        fill="none"
        stroke="currentColor"
        strokeWidth="3.5"
        strokeDasharray={circumference}
        strokeDashoffset={circumference - (progress / 100) * circumference}
        strokeLinecap="round"
        className={cn(
          "ease-lagon transition-[stroke-dashoffset] duration-500",
          tone === "success" ? "text-success-ink" : "text-warning-ink",
        )}
      />
    </svg>
  );
};

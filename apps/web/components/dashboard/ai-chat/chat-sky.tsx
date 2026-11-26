import { cn } from "@louez/utils";

/**
 * The assistant's pink sky (globals.css, Ciel) across the top of an empty
 * chat, edge to edge, fading into the surface before the suggestions. It
 * sits in the scroll area, behind the welcome or the locked card, and goes
 * away with the first message: the conversation itself stays on white.
 * The content after it needs `relative` to stay above it.
 */
export const ChatSky = ({ className }: { className?: string }) => (
  <div
    aria-hidden
    className={cn(
      // overflow-hidden: the drifting sky is wider than its box, and the
      // scroll area would otherwise scroll sideways.
      "sky sky-pink sky-drift sky-fade pointer-events-none absolute inset-x-0 top-0 h-[min(65%,480px)] overflow-hidden",
      className,
    )}
  />
);

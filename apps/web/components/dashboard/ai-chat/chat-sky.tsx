import { cn } from "@louez/utils";

/**
 * The assistant's light (globals.css, Lumières) across the top of an empty
 * chat, edge to edge, fading into the surface before the suggestions. It
 * sits in the scroll area, behind the header, the welcome or the locked card,
 * and goes away with the first message: the conversation itself stays on
 * white. Nacre, pastels close to white (lilac, peach, sage: the Prisme's
 * family, quiet), because running text sits on it (the header's muted line,
 * the hint): measured at its darkest pixel, muted text holds 4.58:1 by day. The saturated Prisme is the
 * orb's own. The content after it needs `relative` to stay above it.
 */
export const ChatSky = ({ className }: { className?: string }) => (
  <div
    aria-hidden
    className={cn(
      // overflow-hidden: the drifting sky is wider than its box, and the
      // scroll area would otherwise scroll sideways.
      "sky sky-nacre sky-drift sky-fade pointer-events-none absolute inset-x-0 top-0 h-[min(65%,480px)] overflow-hidden",
      className,
    )}
  />
);

import { cn } from "@louez/utils";

import { Ciel } from "@/components/shared/ciel";

/**
 * The assistant's sky (the Prune Ciel, live) across the top of an empty chat,
 * edge to edge, fading into the surface before the suggestions. It sits in the
 * scroll area, behind the header, the welcome or the locked card, and goes
 * away with the first message: the conversation itself stays on white.
 * Running text sits on it (the header's muted line, the hint), so it lies
 * under a deep veil, white by day and dark by night: muted text holds 4.5:1
 * at the sky's darkest pixel. The content after it needs `relative` to stay
 * above it.
 */
export const ChatSky = ({ className }: { className?: string }) => (
  <div
    aria-hidden
    className={cn(
      "pointer-events-none absolute inset-x-0 top-0 h-[min(65%,480px)] [mask-image:linear-gradient(180deg,#000_45%,transparent)]",
      className,
    )}
  >
    <Ciel
      animated
      className="absolute inset-0 [--chat-veil:oklch(1_0_0/93%)] dark:[--chat-veil:oklch(0.18_0.005_75/88%)]"
      name="prune"
      veil="var(--chat-veil)"
    />
  </div>
);

import { cn } from "@louez/utils";

import { ASSISTANTS } from "./util.assistants";

/**
 * The assistants that can connect to Louez, as one tight stack of their marks,
 * each badge cut out of the one before by a ring of the page's background:
 * Claude and Mistral Vibe in their colors, ChatGPT and Grok in the text
 * color, as their brands ask. The overlap (6px) stays under each mark's
 * margin in its badge (7px), so no mark is covered. All four keep the same
 * badge, Mistral's included, so the stack reads as one group.
 */
export const AgentLogos = ({ className }: { className?: string }) => (
  <ul className={cn("flex shrink-0 -space-x-s", className)}>
    {ASSISTANTS.map(({ key, name, Icon }) => (
      <li
        key={key}
        className="bg-background text-foreground border-border ring-background flex size-7 items-center justify-center corner-full edge-s ring-2"
      >
        <Icon role="img" aria-label={name} className="size-3.5" />
      </li>
    ))}
  </ul>
);

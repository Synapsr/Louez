import { cn } from "@louez/utils";

import { AiAssistantNavIcon } from "@/components/dashboard/ai-mascot/ai-mascot";

/**
 * The assistant's orb as a navigation icon. The orb sizes itself inline, so
 * the rows' 18px (20px in the rail) is restated with `!` to sit on the line
 * icons' grid; a caller that draws its icons larger restates its own size.
 */
export const RailSizedAiIcon = ({ className }: { className?: string }) => (
  <AiAssistantNavIcon
    className={cn("size-4.5! group-data-[collapsible=icon]:size-5!", className)}
  />
);

import type { ReactNode } from "react";

import { MenuItem, Tooltip, TooltipContent, TooltipTrigger } from "@louez/ui";

interface BlockedMenuItemProps {
  icon: ReactNode;
  label: string;
  /** Why, in a word or two, under the label: a finger opens no tooltip. */
  reason: string;
  /** Why, and what to do instead, on hover. */
  hint: string;
}

/** An action that cannot be used yet stays in its menu, disabled, with why. */
export const BlockedMenuItem = ({ icon, label, reason, hint }: BlockedMenuItemProps) => (
  <Tooltip>
    <TooltipTrigger render={<MenuItem disabled className="data-disabled:pointer-events-auto" />}>
      {icon}
      <span className="flex flex-col">
        <span>{label}</span>
        <span className="text-body-s font-regular">{reason}</span>
      </span>
    </TooltipTrigger>
    {/* Beside the menu: above, it would cover the actions that can be used. */}
    <TooltipContent side="left" className="max-w-64">
      {hint}
    </TooltipContent>
  </Tooltip>
);

"use client";

import type { ReactNode } from "react";

import { Button, Popover, PopoverPopup, PopoverTrigger } from "@louez/ui";
import { HelpCircleIcon } from "@louez/ui/icons";
import { cn } from "@louez/utils";

interface HelpPopoverProps {
  /** What the "?" explains: the accessible name of the button and of its popover. */
  label: string;
  /** The explanation, in `PopoverDescription`s. */
  children: ReactNode;
  /** Placement of the "?" beside its text. */
  className?: string;
}

/**
 * The "?" beside a label: an explanation opened by a click, a tap or the
 * keyboard, for what would be too long under the label. A button of its own:
 * never put it inside a `<label>` (see the `help` slot of `SettingsRow`).
 */
export const HelpPopover = ({ label, children, className }: HelpPopoverProps) => (
  <Popover>
    <PopoverTrigger
      render={
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={label}
          className={cn("text-muted-foreground -my-xs align-middle", className)}
        />
      }
    >
      <HelpCircleIcon aria-hidden="true" />
    </PopoverTrigger>
    {/* The popup is a dialog: it takes the trigger's name. */}
    <PopoverPopup side="bottom" align="start" className="max-w-72" aria-label={label}>
      <div className="space-y-m p-xs">{children}</div>
    </PopoverPopup>
  </Popover>
);

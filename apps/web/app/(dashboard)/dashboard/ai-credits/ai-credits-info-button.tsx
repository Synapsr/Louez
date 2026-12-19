"use client";

import type { ReactNode } from "react";

import { Info } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button, Popover, PopoverDescription, PopoverPopup, PopoverTrigger } from "@louez/ui";

interface AiCreditsInfoButtonProps {
  /** What the details are about (the section's title), to name the button. */
  subject: string;
  /** The details: one line per entry. */
  lines: ReactNode[];
}

/**
 * The "ⓘ" beside a section title: secondary facts in a popover, opened by a
 * click, a tap or the keyboard (a tooltip would hide them from touch). The
 * button is 28px, its hit area 44px on a phone.
 */
export const AiCreditsInfoButton = ({ subject, lines }: AiCreditsInfoButtonProps) => {
  const tCommon = useTranslations("common");
  const label = `${tCommon("details")} · ${subject}`;

  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={label}
            className="text-muted-foreground hover:text-foreground aria-expanded:text-foreground -my-xs after:absolute after:-inset-2 sm:after:hidden"
          />
        }
      >
        <Info aria-hidden className="size-4" />
      </PopoverTrigger>
      {/* The popup is a dialog: it takes the trigger's name. */}
      <PopoverPopup side="bottom" align="start" className="max-w-72" aria-label={label}>
        <div className="space-y-xs p-xs">
          {lines.map((line, index) => (
            // The lines are fixed for a render: their order is their identity.
            // eslint-disable-next-line react/no-array-index-key
            <PopoverDescription key={index} className="text-body-m">
              {line}
            </PopoverDescription>
          ))}
        </div>
      </PopoverPopup>
    </Popover>
  );
};

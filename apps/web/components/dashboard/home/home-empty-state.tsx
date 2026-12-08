"use client";

import { type ComponentType, type ReactNode, useId } from "react";

import { DialogIcon } from "@louez/ui";
import type { GlassIconProps } from "@louez/ui/icons/glass";

type GlassIcon = ComponentType<GlassIconProps & { uniqueId?: string }>;

interface HomeEmptyStateProps {
  /** The glass icon of what will fill the card. */
  icon: GlassIcon;
  title: string;
  /** A sentence, or a link when the state points somewhere (the next busy day). */
  description: ReactNode;
}

/**
 * The single empty state of the home cards: the dialogs' tile (a white key
 * with its hairline, the same one a dialog sets on its Lumière band), its
 * glass icon, a title and one line, centred in the card's height. No Lumière
 * here: several cards can be empty at once, and a screen gets one at most.
 * No action of its own — creating a reservation is the top bar's
 * « Nouvelle réservation ».
 */
export const HomeEmptyState = ({ icon: Icon, title, description }: HomeEmptyStateProps) => {
  const id = useId();

  return (
    <div
      className="flex flex-1 flex-col items-center justify-center gap-3 px-4 py-6 text-center"
    >
      <DialogIcon className="animate-enter mb-0 [&_svg]:size-9">
        <Icon uniqueId={`${id}-icon`} size={36} />
      </DialogIcon>
      <div className="flex max-w-sm flex-col items-center gap-1.5">
        <p className="text-base font-bold tracking-tight text-balance">{title}</p>
        <p className="text-muted-foreground text-sm text-balance">{description}</p>
      </div>
    </div>
  );
};

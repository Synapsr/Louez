"use client";

import type * as React from "react";

import { X } from "lucide-react";

import { SidebarMenuAction, SidebarMenuButton, SidebarMenuItem } from "@louez/ui";

interface SidebarPromptItemProps {
  icon: React.ComponentType<{ className?: string }>;
  /** Imperative and short: the row is the whole pitch, the dialog says the rest. */
  label: string;
  onOpen: () => void;
  onDismiss: () => void;
  dismissLabel: string;
}

/**
 * A nudge (install the app, turn push on) shaped as a footer row of the
 * sidebar, as in prod: the same icon column and height as « Aide », an
 * attention dot on the icon, and a × to put it away. The dot rides the icon
 * because the right edge belongs to the ×, always visible on touch
 * (`showOnHover` only hides it from `md` up).
 */
export const SidebarPromptItem = ({
  icon: Icon,
  label,
  onOpen,
  onDismiss,
  dismissLabel,
}: SidebarPromptItemProps) => (
  <SidebarMenuItem>
    <SidebarMenuButton onClick={onOpen} tooltip={label}>
      <span className="relative flex shrink-0">
        <Icon />
        <span
          aria-hidden
          className="bg-primary ring-sidebar pointer-events-none absolute -top-0.5 -right-0.5 size-2 rounded-full ring-2"
        />
      </span>
      <span>{label}</span>
    </SidebarMenuButton>
    <SidebarMenuAction
      showOnHover
      onClick={onDismiss}
      aria-label={dismissLabel}
      className="top-1/2 -translate-y-1/2 peer-data-[size=default]/menu-button:top-1/2"
    >
      <X />
    </SidebarMenuAction>
  </SidebarMenuItem>
);
